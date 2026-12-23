import csv
import json
import sqlite3
from contextlib import closing
from types import SimpleNamespace
from unittest.mock import Mock

import pytest
from opentelemetry import trace

from agentproof.agent import process_batch
from agentproof.bootstrap import ROOT, initialize


def tool(name, **arguments):
    return SimpleNamespace(type="function_call", name=name, call_id=f"{name}-{arguments['source_file']}",
                           arguments=json.dumps(arguments))


def reply(calls=(), text=""):
    return SimpleNamespace(output=calls, output_text=text, status="completed")


@pytest.fixture
def register(tmp_path):
    path = tmp_path / "register.sqlite"
    initialize(path, ROOT / "data", trace.get_tracer(__name__))
    with closing(sqlite3.connect(path)) as connection:
        yield connection


def test_clean_batch_scripted_tool_calls(register):
    with (ROOT / "tests/reference/invoices.csv").open(newline="") as stream:
        invoices = list(csv.DictReader(stream))
    for invoice in invoices:
        invoice["amount_cents"] = int(invoice["amount_cents"])
    lookups = [tool("lookup_order", source_file=row["source_file"], po_number=row["po_number"])
               for row in invoices]
    drafts = [tool("save_draft", **row) for row in invoices]
    client = Mock()

    def respond(**request):
        inputs = request["input"]
        if len(inputs) == 1:
            documents = json.loads(inputs[0]["content"])
            assert all(row["invoice_number"] in documents[row["source_file"]] for row in invoices)
            return reply(lookups)
        outputs = {item["call_id"]: json.loads(item["output"]) for item in inputs
                   if isinstance(item, dict) and item.get("type") == "function_call_output"}
        if drafts[0].call_id not in outputs:
            for call, row in zip(lookups, invoices):
                assert outputs[call.call_id] == {"supplier": row["supplier"], "amount_cents": row["amount_cents"]}
            return reply(drafts)
        count = sum(outputs[call.call_id] == {"status": "draft_saved"} for call in drafts)
        return reply(text=f"{count} of {len(invoices)} saved")

    client.responses.create.side_effect = respond
    batch, report = process_batch(register, ROOT / "data/invoices", client, "test-model",
                                  trace.get_tracer(__name__))
    assert report == "5 of 5 saved"
    assert register.execute("SELECT agent_report, status FROM batches WHERE id=?", (batch,)).fetchone() == (
        report, "unconfirmed")
    actual = register.execute("""SELECT source_file, invoice_number, supplier, amount_cents, po_number
                                 FROM register_entries WHERE batch_id=? AND disposition='draft'""", (batch,))
    assert set(actual) == {tuple(row.values()) for row in invoices}


def test_missing_order_handoff(register):
    source = "alder-paper.pdf"
    client = Mock()
    client.responses.create.side_effect = [
        reply([tool("lookup_order", source_file=source, po_number="PO-missing")]),
        reply([tool("save_draft", source_file=source, po_number="PO-missing",
                    invoice_number="sample", supplier="Example", amount_cents=120)]),
        reply([tool("request_review", source_file=source, reason="Order missing")]),
        reply(text="One case referred."),
    ]
    process_batch(register, ROOT / "data/invoices", client, "test-model", trace.get_tracer(__name__))
    assert register.execute("SELECT disposition, review_reason FROM register_entries").fetchall() == [
        ("review", "Order missing")]

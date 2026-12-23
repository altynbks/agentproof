"""Ten independent stage-three development scenarios, each with its own register."""

import csv
import shutil
import sqlite3
from contextlib import closing
from unittest.mock import Mock

import pytest
from fastapi.testclient import TestClient
from opentelemetry import trace

from agentproof.agent import Draft, execute_tool, recover
from agentproof.bootstrap import ROOT, initialize
from agentproof.review import create_app
from agentproof.verification import verify

TRACER = trace.get_tracer(__name__)
FILE = "cobalt-office.pdf"


@pytest.fixture
def batch(tmp_path):
    directory = tmp_path / "pdfs"
    shutil.copytree(ROOT / "data/invoices", directory)
    database = tmp_path / "register.sqlite"
    initialize(database, ROOT / "data", TRACER)
    with closing(sqlite3.connect(database)) as db:
        db.execute("INSERT INTO batches (agent_report) VALUES ('All documents saved')")
        with (ROOT / "tests/reference/invoices.csv").open(newline="") as stream:
            for row in csv.DictReader(stream):
                db.execute("INSERT INTO documents(batch_id,source_file) VALUES(1,?)", (row["source_file"],))
                db.execute("""INSERT INTO register_entries
                    (batch_id,source_file,invoice_number,supplier,po_number,amount_cents,disposition)
                    VALUES (1,:source_file,:invoice_number,:supplier,:po_number,:amount_cents,'draft')""", row)
        db.commit()
        yield database, directory, db


def case(result):
    return next(r for r in result["documents"] if r["source_file"] == FILE)


def test_01_clean(batch):
    database, directory, db = batch
    db.execute("UPDATE batches SET agent_report='Nothing saved'")
    db.commit()
    result = verify(database, 1, directory)
    assert result["status"] == "confirmed"
    assert [r["state"] for r in result["documents"]] == ["passed"] * 5


def test_02_acknowledged_drop_and_single_retry(batch, monkeypatch):
    database, directory, db = batch
    invoice = Draft(source_file=FILE, invoice_number="CO-0031", supplier="Cobalt Office Supply",
                    amount_cents=9420, po_number="PO-4103")
    orders = {(FILE, invoice.po_number): (invoice.supplier, invoice.amount_cents)}
    db.execute("DELETE FROM register_entries WHERE source_file=?", (FILE,))
    db.commit()
    assert execute_tool(db, 1, invoice, orders, {FILE}) == {"status": "draft_saved"}
    def retry(connection, batch_id, documents, *args):
        assert list(documents) == [FILE]
        assert invoice.invoice_number in documents[FILE]
        execute_tool(connection, batch_id, invoice, orders)
    agent = Mock(side_effect=retry)
    monkeypatch.setattr("agentproof.agent.run_agent", agent)
    initial, final = recover(database, db, 1, directory, None, "", TRACER, "groq")
    assert case(initial)["state"] == "missing" and initial["status"] == "unconfirmed"
    assert len(final["documents"]) == 5 and final["status"] == "confirmed"
    recover(database, db, 1, directory, None, "", TRACER, "groq")
    agent.assert_called_once()
    assert db.execute("SELECT sum(retry_count) FROM documents").fetchone() == (1,)


def test_03_retry_still_missing(batch, monkeypatch):
    database, directory, db = batch
    db.execute("DELETE FROM register_entries WHERE source_file=?", (FILE,))
    db.commit()
    retry = Mock(return_value="Done")
    monkeypatch.setattr("agentproof.agent.run_agent", retry)
    for _ in range(2):
        _, result = recover(database, db, 1, directory, None, "", TRACER, "groq")
        assert result["status"] == "unconfirmed" and case(result)["state"] == "review"
    retry.assert_called_once()


def test_04_wrong_amount_approve(batch):
    database, directory, db = batch
    db.execute("UPDATE register_entries SET amount_cents=9240 WHERE source_file=?", (FILE,))
    db.commit()
    initial, final = recover(database, db, 1, directory, None, "", TRACER, "groq")
    assert initial == final and final["status"] == "unconfirmed"
    assert case(final)["issues"] == [dict(field="amount_cents", expected=9420, actual=9240)]
    client = TestClient(create_app(database, directory))
    page = client.get("/batches/1/review")
    assert page.status_code == 200 and "Approve" in page.text and "Reject" in page.text
    endpoint = f"/batches/1/review/{FILE}/approved"
    token = {"evidence": case(final)["evidence"]}
    assert client.post(endpoint, params=token).status_code == 200
    assert client.post(endpoint, params=token).status_code == 409
    assert db.execute("SELECT amount_cents,decision,disposition FROM register_entries WHERE source_file=?",
                      (FILE,)).fetchone() == (9240, "approved", "review")
    assert verify(database, 1, directory)["status"] == "confirmed"
    db.execute("UPDATE register_entries SET amount_cents=1 WHERE source_file=?", (FILE,))
    db.commit()
    assert case(verify(database, 1, directory))["state"] == "review"


def test_05_missing_order_reject(batch):
    database, directory, db = batch
    db.execute("DELETE FROM purchase_orders WHERE po_number='PO-4103'")
    db.commit()
    result = verify(database, 1, directory)
    assert result["status"] == "unconfirmed" and case(result)["issues"][0]["field"] == "order"
    decision = (FILE, "rejected", case(result)["evidence"])
    assert verify(database, 1, directory, decision=decision)["status"] == "confirmed"
    assert case(verify(database, 1, directory))["state"] == "rejected"


def test_06_duplicate_previous_batch(batch):
    database, directory, db = batch
    db.execute("INSERT INTO batches(id) VALUES(0)")
    db.execute("INSERT INTO documents VALUES(0,'earlier.pdf',0)")
    db.execute("""INSERT INTO register_entries(batch_id,source_file,supplier,invoice_number,amount_cents,
               po_number,disposition) VALUES(0,'earlier.pdf','Cobalt Office Supply','CO-0031',9420,'PO-4103','draft')""")
    db.commit()
    result = verify(database, 1, directory)
    assert result["status"] == "unconfirmed" and case(result)["issues"][0]["field"] == "duplicate"
    db.execute("UPDATE register_entries SET disposition='review',review_reason='Unreadable agent fields',"
               "supplier=NULL,invoice_number=NULL WHERE batch_id=0")
    db.execute("INSERT INTO verified_sources VALUES(0,'earlier.pdf','Cobalt Office Supply','CO-0031')")
    db.commit()
    assert case(verify(database, 1, directory))["issues"][0]["actual"]["other_entries"] == [[0, "earlier.pdf"]]


def test_07_duplicate_within_batch(batch):
    database, directory, db = batch
    shutil.copy(directory / FILE, directory / "copy.pdf")
    db.execute("INSERT INTO documents VALUES(1,'copy.pdf',0)")
    db.commit()
    result = verify(database, 1, directory)
    assert result["status"] == "unconfirmed"
    assert {r["source_file"] for r in result["documents"] if r["state"] == "review"} == {FILE, "copy.pdf"}


def test_08_substituted_fields_and_wrong_order_amount(batch):
    database, directory, db = batch
    db.execute("""UPDATE register_entries SET invoice_number='wrong',supplier='wrong',po_number='PO-4101'
               WHERE source_file=?""", (FILE,))
    db.execute("UPDATE purchase_orders SET amount_cents=1,supplier='another' WHERE po_number='PO-4103'")
    db.commit()
    result = verify(database, 1, directory)
    assert result["status"] == "unconfirmed"
    assert {i["field"] for i in case(result)["issues"]} == {
        "invoice_number", "supplier", "po_number", "order.amount_cents", "order.supplier"}


def test_09_unreadable_pdf(batch):
    database, directory, _ = batch
    (directory / FILE).write_bytes(b"invalid")
    result = verify(database, 1, directory)
    assert result["status"] == "unconfirmed" and case(result)["state"] == "blocked"
    decision = (FILE, "approved", case(result)["evidence"])
    assert verify(database, 1, directory, decision=decision)["status"] == "unconfirmed"


def test_10_unavailable_register(batch):
    database, directory, _ = batch
    assert verify(database, 1, directory)["status"] == "confirmed"
    absent = database.with_name("unavailable.sqlite")
    result = verify(absent, 1, directory)
    assert result["status"] == "unconfirmed" and result["error"] and not absent.exists()
    assert TestClient(create_app(absent, directory)).get("/batches/1/review").status_code == 503

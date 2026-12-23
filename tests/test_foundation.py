import csv
import json
import sqlite3
from contextlib import closing
from decimal import Decimal

import pytest
from opentelemetry import trace
from pypdf import PdfReader

from agentproof.bootstrap import ROOT, initialize
from agentproof.tracing import start_tracing


with (ROOT / "tests/reference/invoices.csv").open(newline="") as stream:
    REFERENCE = list(csv.DictReader(stream))


@pytest.fixture
def register(tmp_path):
    path = tmp_path / "register.sqlite"
    for _ in range(2):
        initialize(path, ROOT / "data", trace.get_tracer(__name__))
    with closing(sqlite3.connect(path)) as connection:
        connection.execute("PRAGMA foreign_keys = ON")
        yield connection


def test_clean_seed(register):
    files = {path.name for path in (ROOT / "data/invoices").glob("*.pdf")}
    assert len(files) == len(REFERENCE) == 5
    assert files == {row["source_file"] for row in REFERENCE}
    assert set(register.execute("SELECT * FROM purchase_orders")) == {
        (row["po_number"], row["supplier"], int(row["amount_cents"])) for row in REFERENCE
    }
    assert register.execute("SELECT count(*) FROM register_entries").fetchone() == (0,)


@pytest.mark.parametrize("row", REFERENCE, ids=lambda row: row["source_file"])
def test_pdf_labels(row):
    text = PdfReader(ROOT / "data/invoices" / row["source_file"]).pages[0].extract_text()
    fields = dict(line.split(": ", 1) for line in text.splitlines() if ": " in line)
    assert fields["Supplier"] == row["supplier"]
    assert fields["Invoice number"] == row["invoice_number"]
    assert fields["Purchase order"] == row["po_number"]
    amount = Decimal(fields["Total due"].removeprefix("USD ").replace(",", ""))
    assert amount * 100 == int(row["amount_cents"])


def test_register_constraints(register):
    register.execute("INSERT INTO batches DEFAULT VALUES")
    assert register.execute("SELECT status FROM batches").fetchone() == ("unconfirmed",)
    register.execute("INSERT INTO documents VALUES (1, 'sample.pdf', 0)")
    review = """INSERT INTO register_entries
        (batch_id, source_file, disposition, review_reason) VALUES (1, ?, 'review', 'Missing PO')"""
    register.execute(review, ("sample.pdf",))
    for file in ("sample.pdf", "outside-manifest.pdf"):
        with pytest.raises(sqlite3.IntegrityError):
            register.execute(review, (file,))
    with pytest.raises(sqlite3.IntegrityError):
        register.execute("INSERT INTO purchase_orders VALUES ('PO-X', 'Example', 1.25)")


def test_trace_contains_actual_operations(tmp_path):
    target = tmp_path / "spans.jsonl"
    with start_tracing(tmp_path / ".env", target) as tracer:
        with tracer.start_as_current_span("agentproof.bootstrap"):
            initialize(tmp_path / "db", ROOT / "data", tracer)
    spans = [json.loads(line) for line in target.read_text().splitlines()]
    root, = [span for span in spans if span["parent_id"] is None]
    children = [span for span in spans if span["parent_id"] == root["context"]["span_id"]]
    assert len(children) == 6
    orders, = [span for span in children if span["name"] == "register.initialize"]
    assert orders["attributes"]["order.count"] == 5
    assert {span["attributes"]["document.name"] for span in children
            if span["name"] == "document.inspect"} == {row["source_file"] for row in REFERENCE}

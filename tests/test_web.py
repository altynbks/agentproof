import sqlite3
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from threading import Event

from fastapi.testclient import TestClient
from opentelemetry import trace

from agentproof.agent import Draft, Lookup, execute_tool
from agentproof.bootstrap import ROOT, initialize
from agentproof.review import create_app


def test_web_launch_lost_write_and_review(tmp_path, monkeypatch):
    database = tmp_path / "web.sqlite"
    invoices = tmp_path / "invoices"
    invoices.mkdir()
    name = "cobalt-office.pdf"
    source = (ROOT / "data/invoices" / name).read_bytes()
    (invoices / name).write_bytes(source)
    initialize(database, ROOT / "data", trace.get_tracer(__name__))
    monkeypatch.setattr("agentproof.review.dotenv_values", lambda _: {"OPENAI_API_KEY": "offline"})

    def scripted(connection, batch, documents, client, model, tracer, provider, drop_once=None):
        assert list(documents) == [name]
        args = Draft(source_file=name, invoice_number="CO-0031", supplier="Cobalt Office Supply",
                     amount_cents=9420, po_number="PO-4103")
        orders = {}
        execute_tool(connection, batch, Lookup(source_file=name, po_number=args.po_number), orders)
        receipt = execute_tool(connection, batch, args, orders, drop_once)
        assert receipt["status"] == "draft_saved"
        return "One draft saved."

    monkeypatch.setattr("agentproof.agent.run_agent", scripted)
    client = TestClient(create_app(database, invoices, fault_override=name))
    assert "Enabled" in client.get("/").text
    response = client.post("/batches", follow_redirects=False)
    assert response.status_code == 303
    # Reopen on a fresh app with the fault switched off. Historical evidence survives.
    client = TestClient(create_app(database, invoices))
    assert "Off" in client.get("/").text
    page = client.get(response.headers["location"])
    for label in ("Confirmed", "Enabled", "One draft saved.", name, "First check · Missing",
                  "One draft or handoff", "No register entry", "Retried once"):
        assert label in page.text
    assert client.get(f"/batches/1/documents/{name}").content == source
    assert client.get(f"/batches/99/documents/{name}").status_code == 404
    with closing(sqlite3.connect(database)) as db, db:
        db.execute("UPDATE register_entries SET amount_cents=2400")
    page = client.get("/batches/1/review")
    assert all(label in page.text for label in ("Unconfirmed", "USD 94.20", "USD 24.00", "Approve", "Reject"))


def test_unavailable_workspace_and_foreign_post(tmp_path):
    path = tmp_path / "absent.sqlite"
    client = TestClient(create_app(path, tmp_path))
    home = client.get("/")
    assert home.status_code == 503 and "Register unavailable" in home.text
    assert client.post("/batches", headers={"Origin": "https://example.org"}).status_code == 403
    assert not path.exists()


def test_batch_workspace_states_and_source_pdf(tmp_path, monkeypatch):
    database = tmp_path / "workspace.sqlite"
    invoices = tmp_path / "invoices"
    invoices.mkdir()
    name = "cobalt-office.pdf"
    source = (ROOT / "data/invoices" / name).read_bytes()
    (invoices / name).write_bytes(source)
    with closing(sqlite3.connect(database)) as db:
        db.executescript((ROOT / "agentproof/schema.sql").read_text())
    client = TestClient(create_app(database, invoices))

    empty = client.get("/")
    assert empty.status_code == 200
    assert all(label in empty.text for label in ("No batches to display.", "Invoices", "Result", "Demo settings"))
    assert client.get(f"/sources/{name}").content == source
    assert client.get("/sources/missing.pdf").status_code == 404

    started, release = Event(), Event()

    def failing_run(*args, **kwargs):
        started.set()
        if not release.wait(10):
            raise RuntimeError("Test run timed out")
        raise ValueError("Batch processing failed")

    monkeypatch.setattr("agentproof.review.run_configured", failing_run)
    with ThreadPoolExecutor(max_workers=1) as executor:
        pending = executor.submit(client.post, "/batches")
        try:
            assert started.wait(10)
            processing = client.get("/")
            assert "Processing invoices" in processing.text
            assert "disabled" in processing.text
        finally:
            release.set()
        failed = pending.result(timeout=10)
    assert failed.status_code == 503 and "Batch processing failed" in failed.text

    with closing(sqlite3.connect(database)) as db, db:
        db.execute("INSERT INTO batches(id,status) VALUES (1,'unconfirmed'),(2,'confirmed')")
        db.executemany("INSERT INTO documents(batch_id,source_file) VALUES (?,?)",
                       [(1, name), (1, "other.pdf"), (2, name)])
        db.execute("""INSERT INTO register_entries(batch_id,source_file,disposition,review_reason)
                      VALUES (1,?,'review','Check amount')""", (name,))
    ready = client.get("/")
    assert ready.status_code == 200
    assert all(label in ready.text for label in ("Batch 1", "Batch 2", "1 needs review", "Confirmed"))

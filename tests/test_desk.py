import json
import sqlite3
from contextlib import closing

from fastapi.testclient import TestClient

from agentproof.agent import Draft, Lookup, Review, execute_tool
from agentproof.bootstrap import ROOT
from agentproof.review import create_app
from agentproof.verification import pdf_fields


def test_desk_stream_and_evidence_first_review(tmp_path, monkeypatch):
    demo = ROOT / "agentproof/static/demo"
    monkeypatch.setattr("agentproof.review.ROOT", tmp_path)
    monkeypatch.setattr("agentproof.review.dotenv_values", lambda _: {"OPENAI_API_KEY": "offline"})

    def scripted(db, batch, documents, client, model, tracer, provider, drop_once=None):
        orders = {}
        for name in documents:
            fields = pdf_fields(demo / name)
            if name == "invoice-5.pdf":
                execute_tool(db, batch, Review(source_file=name, reason="Check supplier"), orders)
            else:
                execute_tool(db, batch, Lookup(source_file=name, po_number=fields["po_number"]), orders)
                execute_tool(db, batch, Draft(source_file=name, **fields), orders, drop_once)
        return "The agent finished processing the batch."

    monkeypatch.setattr("agentproof.agent.run_agent", scripted)
    client = TestClient(create_app(tmp_path / "unused.sqlite", tmp_path))
    page = client.get("/design-preview")
    assert page.status_code == 200
    assert "Test fault enabled" in page.text and "CP-1076" in page.text
    assert 'id="case-actions"' in page.text and 'id="comparison"' in page.text
    assert client.post("/design-preview/run", headers={"Origin": "https://example.org"}).status_code == 403

    response = client.post("/design-preview/run")
    assert response.status_code == 200
    events = [json.loads(line[6:]) for line in response.text.splitlines() if line.startswith("data: ")]
    assert [event["kind"] for event in events].count("retry") == 1
    checks = [event["result"] for event in events if event["kind"] == "check"]
    assert next(item for item in checks[0]["documents"] if item["source_file"] == "invoice-3.pdf")["state"] == "missing"
    review = next(item for item in checks[-1]["documents"] if item["state"] == "review")
    assert review["source_file"] == "invoice-5.pdf" and review["evidence"]
    assert "register" in review and "order" in review
    done = events[-1]
    assert done["kind"] == "done" and done["status"] == "unconfirmed"
    path = f"/design-preview/{done['run']}/{done['batch']}/{review['source_file']}/approved"
    result = client.post(path, params={"evidence": review["evidence"]}).json()
    assert result["status"] == "unconfirmed" and result.get("error")
    assert client.post(path, params={"evidence": review["evidence"]}).json().get("error")
    path = path.removesuffix("approved") + "rejected"
    assert client.post(path, params={"evidence": review["evidence"]}).json()["status"] == "confirmed"
    register = tmp_path / "var/desk-runs" / done["run"] / "register.sqlite"
    assert register.is_file()
    with closing(sqlite3.connect(register)) as db:
        assert db.execute("SELECT COUNT(*) FROM review_receipts").fetchone()[0] == 1


def test_desk_stream_failure_is_unconfirmed(tmp_path, monkeypatch):
    monkeypatch.setattr("agentproof.review.ROOT", tmp_path)

    def unavailable(*args, **kwargs):
        raise RuntimeError("provider unavailable")

    monkeypatch.setattr("agentproof.review.run_configured", unavailable)
    client = TestClient(create_app(tmp_path / "unused.sqlite", tmp_path))
    response = client.post("/design-preview/run")
    events = [json.loads(line[6:]) for line in response.text.splitlines() if line.startswith("data: ")]
    assert events[-1]["kind"] == "error"
    assert "Unconfirmed" in events[-1]["text"]

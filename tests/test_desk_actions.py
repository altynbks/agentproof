import json
import sqlite3
from contextlib import closing

import pytest
from fastapi.testclient import TestClient

from agentproof.bootstrap import ROOT
from agentproof.desk_actions import act, history
from agentproof.review import create_app
from agentproof.verification import connect, pdf_fields, verify


@pytest.fixture
def desk(tmp_path, monkeypatch):
    monkeypatch.setattr("agentproof.review.ROOT", tmp_path)
    database = tmp_path / "var/desk-runs/runabc/register.sqlite"
    database.parent.mkdir(parents=True)
    directory = ROOT / "agentproof/static/demo"
    names = ["invoice-1.pdf", "invoice-5.pdf"]
    with closing(sqlite3.connect(database)) as db, db:
        db.executescript((ROOT / "agentproof/schema.sql").read_text())
        db.execute("INSERT INTO batches(id) VALUES (1)")
        for name in names:
            fields = pdf_fields(directory / name)
            db.execute("INSERT INTO purchase_orders VALUES (:po_number,:supplier,:amount_cents)", fields)
            db.execute("INSERT INTO documents(batch_id,source_file) VALUES (1,?)", (name,))
            db.execute("""INSERT INTO register_entries
                (batch_id,source_file,invoice_number,supplier,amount_cents,po_number,disposition)
                VALUES (1,:name,:invoice_number,:supplier,:amount_cents,:po_number,'draft')""",
                dict(fields, name=name))
        db.execute("UPDATE register_entries SET amount_cents=amount_cents+100 WHERE source_file=?", (names[1],))
    return database, directory, names[1]


def find(result, name):
    return next(item for item in result["documents"] if item["source_file"] == name)


def test_correction_uses_pdf_rechecks_and_is_idempotent(desk):
    database, directory, name = desk
    before = verify(database, 1, directory)
    token = find(before, name)["evidence"]
    assert before["status"] == "unconfirmed"
    client = TestClient(create_app(database, directory))
    url = f"/design-preview/runabc/1/{name}/actions/corrected"
    response = client.post(url, params={"evidence": token}, json={"amount_cents": 1})
    assert response.status_code == 200 and response.json()["status"] == "confirmed"
    assert client.post(url, params={"evidence": token}).status_code == 200
    with closing(connect(database)) as db:
        entry = db.execute("SELECT * FROM register_entries WHERE source_file=?", (name,)).fetchone()
        assert entry["amount_cents"] == pdf_fields(directory / name)["amount_cents"]
        records = history(db, 1, name)
        assert len(records) == 1 and records[0]["created_at"]
        old, new = (json.loads(records[0][key]) for key in ("old_value", "new_value"))
        assert old["amount_cents"] == new["amount_cents"] + 100
        assert old["disposition"] == "review" and new["disposition"] == "draft"


def test_handoff_stays_unconfirmed_and_is_idempotent(desk):
    database, directory, name = desk
    token = find(verify(database, 1, directory), name)["evidence"]
    result = act(database, 1, directory, name, "sent_to_review", token)
    assert result["status"] == "unconfirmed" and find(result, name)["state"] == "in_review"
    assert find(act(database, 1, directory, name, "sent_to_review", token), name)["state"] == "in_review"
    with closing(connect(database)) as db:
        records = history(db, 1, name)
        assert len(records) == 1 and records[0]["action"] == "sent_to_review"
        assert json.loads(records[0]["new_value"])["disposition"] == "review"
    current = find(verify(database, 1, directory), name)
    assert verify(database, 1, directory, decision=(name, "approved", current["evidence"]))["error"]


@pytest.mark.parametrize("problem", ["order", "duplicate"])
def test_correction_refuses_invalid_order_or_duplicate(desk, problem):
    database, directory, name = desk
    fields = pdf_fields(directory / name)
    with closing(connect(database)) as db, db:
        if problem == "order":
            db.execute("UPDATE purchase_orders SET amount_cents=1 WHERE po_number=?", (fields["po_number"],))
        else:
            db.execute("INSERT INTO batches(id) VALUES (2)")
            db.execute("INSERT INTO documents(batch_id,source_file) VALUES (2,'other.pdf')")
            db.execute("INSERT INTO verified_sources VALUES (2,'other.pdf',?,?)",
                       (fields["supplier"], fields["invoice_number"]))
    case = find(verify(database, 1, directory), name)
    with pytest.raises(ValueError, match="purchase order|duplicate"):
        act(database, 1, directory, name, "corrected", case["evidence"])
    assert verify(database, 1, directory)["status"] == "unconfirmed"
    with closing(connect(database)) as db:
        assert history(db, 1, name) == []


def test_full_batch_rechecked_and_stale_approval_refused(desk):
    database, directory, name = desk
    case = find(verify(database, 1, directory), name)
    with closing(connect(database)) as db, db:
        db.execute("UPDATE register_entries SET amount_cents=amount_cents+1 WHERE source_file='invoice-1.pdf'")
    result = act(database, 1, directory, name, "corrected", case["evidence"])
    assert find(result, name)["state"] == "passed" and result["status"] == "unconfirmed"
    other = find(verify(database, 1, directory), "invoice-1.pdf")
    assert verify(database, 1, directory, decision=("invoice-1.pdf", "approved", other["evidence"]))["error"]
    with pytest.raises(ValueError, match="changed"):
        act(database, 1, directory, "invoice-1.pdf", "corrected", "stale")

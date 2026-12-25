"""Explicit, audited actions for the Accounting desk."""

import json
from contextlib import closing

from .verification import connect, evaluate, pdf_fields

FIELDS = ("invoice_number", "supplier", "amount_cents", "po_number")


def act(database, batch, directory, name, action, evidence):
    if action not in ("corrected", "sent_to_review"):
        raise ValueError("Unknown action")
    with closing(connect(database)) as db, db:
        db.execute("BEGIN IMMEDIATE")
        result = evaluate(db, batch, directory)
        case = next((item for item in result["documents"] if item["source_file"] == name), None)
        previous = db.execute("""SELECT 1 FROM desk_actions
            WHERE batch_id=? AND source_file=? AND action=? AND evidence=?""",
            (batch, name, action, evidence)).fetchone()
        if previous:
            return result
        if not case or case["state"] not in ("review", "in_review", "blocked") or case.get("evidence") != evidence:
            raise ValueError("The case changed. Reload the evidence before acting.")
        row = db.execute("SELECT * FROM register_entries WHERE batch_id=? AND source_file=?",
                         (batch, name)).fetchone()
        old = {field: row[field] for field in (*FIELDS, "disposition")}
        old["case_state"] = case["state"]
        if action == "corrected":
            if not all(old[field] is not None for field in FIELDS):
                raise ValueError("There is no complete draft to correct. Send the case to review.")
            if not case["issues"] or any(issue["field"] not in FIELDS for issue in case["issues"]):
                raise ValueError("The purchase order, source or duplicate check failed. Send the case to review.")
            path = (directory / name).resolve()
            if path.parent != directory.resolve():
                raise ValueError("Invalid source document.")
            new = pdf_fields(path)
            order = db.execute("SELECT supplier,amount_cents FROM purchase_orders WHERE po_number=?",
                               (new["po_number"],)).fetchone()
            if not order or (order["supplier"], order["amount_cents"]) != (new["supplier"], new["amount_cents"]):
                raise ValueError("The purchase order does not match the source PDF.")
            db.execute("""UPDATE register_entries SET invoice_number=:invoice_number, supplier=:supplier,
                amount_cents=:amount_cents, po_number=:po_number, disposition='draft',
                review_reason=NULL, decision=NULL, decided_at=NULL
                WHERE batch_id=:batch AND source_file=:name""", dict(new, batch=batch, name=name))
            new["disposition"] = "draft"
            reason = "Draft corrected from source PDF"
        else:
            new = dict(old, disposition="review")
            reason = "Sent to manual review from Accounting desk"
            db.execute("""UPDATE register_entries SET disposition='review', review_reason=?,
                decision=NULL, decided_at=NULL WHERE batch_id=? AND source_file=?""", (reason, batch, name))
        db.execute("""INSERT INTO desk_actions
            (batch_id,source_file,action,evidence,old_value,new_value,reason) VALUES (?,?,?,?,?,?,?)""",
            (batch, name, action, evidence, json.dumps(old, sort_keys=True), json.dumps(new, sort_keys=True), reason))
        # Verify every source and the full register in the same transaction.
        result = evaluate(db, batch, directory)
        updated = next(item for item in result["documents"] if item["source_file"] == name)
        new["case_state"] = updated["state"]
        db.execute("""UPDATE desk_actions SET new_value=?
            WHERE batch_id=? AND source_file=? AND action=? AND evidence=?""",
            (json.dumps(new, sort_keys=True), batch, name, action, evidence))
        return result


def history(db, batch, name):
    return [dict(row) for row in db.execute("""SELECT action,old_value,new_value,reason,created_at
        FROM desk_actions WHERE batch_id=? AND source_file=? ORDER BY rowid DESC""", (batch, name))]

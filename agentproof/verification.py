"""Independent PDF and register verification. No agent or model dependencies."""

import hashlib
import json
import re
import sqlite3
from collections import Counter
from contextlib import closing
from decimal import Decimal
from pathlib import Path

from opentelemetry import trace
from pypdf import PdfReader

LABELS = {"Invoice number": "invoice_number", "Supplier": "supplier",
          "Total due": "amount_cents", "Purchase order": "po_number"}


def pdf_fields(path):
    values = {}
    for page in PdfReader(path).pages:
        for line in page.extract_text().splitlines():
            label, separator, value = line.strip().partition(":")
            key = LABELS.get(label.strip())
            if not separator or not key:
                continue
            value = value.strip()
            if key in values or not value:
                raise ValueError(f"Repeated or empty label: {label}")
            if key == "amount_cents":
                match = re.fullmatch(r"USD (\d+|\d{1,3}(?:,\d{3})+)\.(\d{2})", value, re.ASCII)
                if not match:
                    raise ValueError("Invalid USD total")
                value = int(Decimal(value[4:].replace(",", "")) * 100)
            values[key] = value
    if set(values) != set(LABELS.values()):
        raise ValueError("Missing invoice labels")
    return values


def connect(database):
    connection = sqlite3.connect(Path(database).resolve().as_uri() + "?mode=rw", uri=True)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    return connection


def inspect_document(db, batch, name, expected, repeats, read_error):
    identity = (batch, name)
    rows = db.execute("SELECT * FROM register_entries WHERE batch_id=? AND source_file=?", identity).fetchall()
    if len(rows) > 1:
        return {"source_file": name, "state": "blocked",
                "issues": [{"field": "entry count", "expected": 1, "actual": len(rows)}]}
    row = rows[0] if rows else None
    issues = []

    def issue(field, wanted, actual):
        issues.append({"field": field, "expected": wanted, "actual": actual})

    if read_error:
        issue("PDF", "Readable, unambiguous invoice labels", read_error)
    if row is None:
        issue("entry", "One draft or handoff", None)
    if expected:
        for field, value in expected.items():
            if row and row[field] != value:
                issue(field, value, row[field])
        order = db.execute("SELECT supplier, amount_cents FROM purchase_orders WHERE po_number=?",
                           (expected["po_number"],)).fetchone()
        if not order:
            issue("order", expected["po_number"], None)
        else:
            for field in order.keys():
                if expected[field] != order[field]:
                    issue("order." + field, expected[field], order[field])
        key = expected["supplier"], expected["invoice_number"]
        others = db.execute("""SELECT batch_id,source_file FROM register_entries
            WHERE supplier=:supplier AND invoice_number=:number AND (batch_id,source_file) != (:batch,:file)
            UNION SELECT batch_id,source_file FROM verified_sources
            WHERE supplier=:supplier AND invoice_number=:number AND (batch_id,source_file) != (:batch,:file)
            ORDER BY batch_id,source_file""", dict(supplier=key[0], number=key[1], batch=batch, file=name)).fetchall()
        if repeats[key] > 1 or others:
            issue("duplicate", "Unique supplier and invoice number",
                  {"in_batch_pdfs": repeats[key], "other_entries": [list(r) for r in others]})
    result = {"source_file": name, "issues": issues}
    if row is None and [i["field"] for i in issues] == ["entry"]:
        return dict(result, state="missing")
    if row and row["disposition"] == "draft" and not issues:
        return dict(result, state="passed")
    reason = row["review_reason"] if row and row["disposition"] == "review" else "Independent verification"
    if row is None:
        db.execute("""INSERT INTO register_entries(batch_id,source_file,disposition,review_reason)
                      VALUES (?,?,'review',?)""", (*identity, reason))
        # Evaluate the new handoff as it will appear on the next read.
        return inspect_document(db, batch, name, expected, repeats, read_error)
    if row["disposition"] == "draft":
        db.execute("""UPDATE register_entries SET disposition='review',review_reason=?
                      WHERE batch_id=? AND source_file=?""", (reason, *identity))
    evidence = json.dumps([expected, issues, reason], sort_keys=True)
    token = hashlib.sha256(evidence.encode()).hexdigest()
    receipt = db.execute("""SELECT decision,decided_at FROM review_receipts
                            WHERE batch_id=? AND source_file=? AND evidence=?""", (*identity, evidence)).fetchone()
    decision, at = tuple(receipt) if receipt else (None, None)
    db.execute("""UPDATE register_entries SET decision=?, decided_at=?
                  WHERE batch_id=? AND source_file=?""", (decision, at, *identity))
    has_actions = db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='desk_actions'").fetchone()
    sent = db.execute("""SELECT action FROM desk_actions WHERE batch_id=? AND source_file=?
                         ORDER BY rowid DESC LIMIT 1""", identity).fetchone() if has_actions else None
    state = "blocked" if read_error else decision or "review"
    if decision == "approved" and issues:
        state = "review"
    if sent and sent[0] == "sent_to_review" and not decision:
        state = "in_review"
    return dict(result, state=state,
                evidence=token, reason=reason, snapshot=evidence)


def evaluate(db, batch, directory):
    if not db.execute("SELECT 1 FROM batches WHERE id=?", (batch,)).fetchone():
        raise ValueError("Unknown batch")
    names = [r[0] for r in db.execute("SELECT source_file FROM documents WHERE batch_id=? ORDER BY source_file",
                                      (batch,))]
    if not names:
        raise ValueError("Empty document manifest")
    fields, errors = {}, {}
    for name in names:
        try:
            path = directory / name
            if path.resolve().parent != directory.resolve():
                raise ValueError("Invalid document path")
            fields[name] = pdf_fields(path)
        except Exception as exc:
            # Malformed PDF streams can also raise native decoder errors.
            errors[name] = f"{type(exc).__name__}: {exc}"
    repeats = Counter((f["supplier"], f["invoice_number"]) for f in fields.values())
    db.executemany("""INSERT INTO verified_sources VALUES (?,?,?,?)
        ON CONFLICT(batch_id,source_file) DO UPDATE SET
        supplier=excluded.supplier,invoice_number=excluded.invoice_number""",
        [(batch, name, f["supplier"], f["invoice_number"]) for name, f in fields.items()])
    results = [inspect_document(db, batch, name, fields.get(name), repeats, errors.get(name)) for name in names]
    status = "confirmed" if all(r["state"] in ("passed", "approved", "rejected") for r in results) else "unconfirmed"
    db.execute("UPDATE batches SET status=? WHERE id=?", (status, batch))
    fault = db.execute("SELECT source_file FROM batch_faults WHERE batch_id=?", (batch,)).fetchone()
    return {"batch_id": batch, "status": status, "documents": results, "fault_file": fault[0] if fault else None}


def verify(database, batch, directory, tracer=None, *, decision=None):
    tracer = tracer or trace.get_tracer(__name__)
    with tracer.start_as_current_span("batch.verify") as span:
        span.set_attribute("batch.id", batch)
        try:
            with closing(connect(database)) as db, db:
                db.execute("BEGIN IMMEDIATE")
                result = evaluate(db, batch, directory)
                if decision:
                    name, action, token = decision
                    case = next((r for r in result["documents"] if r["source_file"] == name), None)
                    if (action not in ("approved", "rejected") or not case
                            or case["state"] not in ("review", "in_review")
                            or case["evidence"] != token
                            or (action == "approved" and case["issues"])):
                        result["error"] = "Review changed or already decided. Reload the case."
                    else:
                        db.execute("""INSERT INTO review_receipts(batch_id,source_file,evidence,decision)
                                      VALUES (?,?,?,?)""", (batch, name, case["snapshot"], action))
                        result = evaluate(db, batch, directory)
        except (OSError, sqlite3.Error, ValueError) as exc:
            result = {"batch_id": batch, "status": "unconfirmed", "documents": [], "error": str(exc)}
        for case in result["documents"]:
            case.pop("snapshot", None)
        span.set_attribute("verification.status", result["status"])
        span.set_attribute("verification.states", [r["state"] for r in result["documents"]])
        return result

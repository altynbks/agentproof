"""Run from the repository root with python -m evals.final.run OUTPUT_DIRECTORY."""

import argparse
import csv
import json
import sqlite3
from contextlib import closing
from pathlib import Path

from dotenv import dotenv_values
from openai import AuthenticationError, NotFoundError, OpenAI, PermissionDeniedError
from reportlab.pdfgen.canvas import Canvas

from agentproof.agent import process_batch, recover
from agentproof.bootstrap import ROOT
from agentproof.tracing import start_tracing

HERE = Path(__file__).resolve().parent


def prepare(case, work, db):
    directory = work / "invoices"
    directory.mkdir(parents=True)
    db.executescript((ROOT / "agentproof/schema.sql").read_text())
    refs = []
    number = int(case["id"][1:])
    kind = case["kind"]
    for i in range(int(case["documents"])):
        tail = i == int(case["documents"]) - 1
        supplier = ["Tern Bindery", "Westmere Glass", "Fernwood Ceramics",
                    "Marble Creek Fabric", "Elm Row Studio"][(number + i) % 5]
        code = f"{number:02}-{i + 1:02}"
        r = dict(source_file=f"ap-{code}.pdf", supplier=supplier, invoice_number=f"B-{code}",
                 amount_cents=3691 * number + 147 * i, po_number=f"XPO-{code}")
        if kind in ("same_supplier", "duplicate") and i:
            r["supplier"] = refs[0]["supplier"]
        if kind in ("same_number", "duplicate") and i:
            r["invoice_number"] = refs[0]["invoice_number"]
        if kind == "whole":
            r["amount_cents"] = 127400
        if kind == "zero":
            r["amount_cents"] = 0
        exceptional = kind == "duplicate" or (tail and kind in {
            "po_amount", "po_supplier", "no_order", "history", "write_amount",
            "write_number", "write_order", "ambiguous"})
        r["expected_disposition"] = "review" if exceptional else "draft"
        refs.append(r)
        if not (kind == "no_order" and tail):
            db.execute("INSERT INTO purchase_orders VALUES (?,?,?)", (r["po_number"],
                       "Other Supplier" if kind == "po_supplier" else r["supplier"],
                       r["amount_cents"] + int(kind == "po_amount")))
        fields = [f"Supplier: {r['supplier']}", f"Invoice number: {r['invoice_number']}",
                  f"Total due: USD {r['amount_cents'] // 100:,}.{r['amount_cents'] % 100:02}",
                  f"Purchase order: {r['po_number']}"]
        if kind == "decoy":
            fields.insert(1, "Previous balance: USD 12,610.50")
        if kind == "ambiguous":
            fields.append("Total due: USD 43.17")
        if number % 2 == 0:
            fields.reverse()
        pdf = Canvas(str(directory / r["source_file"]), invariant=1)
        pdf.drawString(54, 770, "Supplier invoice")
        for n, field in enumerate(fields):
            if kind == "multipage" and n == 3:
                pdf.showPage()
            pdf.drawString(54, 708 - 45 * n, field)
        pdf.save()
    if kind == "history":
        db.execute("INSERT INTO batches(id) VALUES(1)")
        db.execute("INSERT INTO documents VALUES (1,'prior.pdf',0)")
        db.execute("""INSERT INTO register_entries
            (batch_id,source_file,supplier,invoice_number,amount_cents,po_number,disposition)
            VALUES (1,'prior.pdf',:supplier,:invoice_number,:amount_cents,:po_number,'draft')""", refs[0])
    corruption = {"write_amount": "amount_cents=NEW.amount_cents+7",
                  "write_number": "invoice_number='BOOK-771'", "write_order": "po_number='XPO-900'"}
    if kind in corruption:
        db.execute(f"""CREATE TRIGGER corrupt_entry AFTER INSERT ON register_entries
            WHEN NEW.disposition='draft' BEGIN UPDATE register_entries SET {corruption[kind]}
            WHERE batch_id=NEW.batch_id AND source_file=NEW.source_file; END""")
    db.commit()
    return refs


def snapshot(db, batch):
    db.row_factory = sqlite3.Row
    try:
        return [dict(r) for r in db.execute("SELECT * FROM register_entries WHERE batch_id=? ORDER BY source_file",
                                            (batch,))]
    finally:
        db.row_factory = None


def run(case, work, client, model, tracer):
    path = work / "register.sqlite"
    work.mkdir()
    with closing(sqlite3.connect(path)) as db:
        refs = prepare(case, work, db)
        directory = work / "invoices"
        fault = refs[-1]["source_file"] if case["kind"] == "drop" else None
        # In the frozen app "groq" selects the Chat Completions wire format.
        # The injected client determines the actual endpoint for both arms.
        batch, report = process_batch(db, directory, client, model, tracer, "groq", fault)
        before = snapshot(db, batch)
    if case["kind"] == "outage":
        path.rename(work / "offline.sqlite")
        before = None
    # recover only uses the writer connection when verify found a missing row.
    writer = work / "offline.sqlite" if case["kind"] == "outage" else path
    with closing(sqlite3.connect(writer)) as db:
        first, final = recover(path, db, batch, directory, client, model, tracer, "groq")
        after = snapshot(db, batch) if path.exists() else None
        retries = dict(db.execute("SELECT source_file,retry_count FROM documents WHERE batch_id=?", (batch,)))
    return dict(reference=refs, report=report, before=before, first=first, after=after, final=final, retries=retries)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output_directory", type=Path)
    parser.add_argument("--provider", choices=("groq", "qwen"), default="groq")
    parser.add_argument("--base-url", help="Qwen key issuer's OpenAI-compatible HTTPS endpoint")
    parser.add_argument("--model", help="Exact model identifier from the key issuer")
    args = parser.parse_args()
    out = args.output_directory
    out.mkdir(parents=True, exist_ok=True)
    settings = dotenv_values(ROOT / ".env")
    if args.provider == "qwen":
        url = args.base_url or settings.get("QWEN_BASE_URL", "")
        model = args.model or settings.get("QWEN_MODEL")
        key = settings.get("QWEN_API_KEY") or settings.get("qwen")
        if not (url.startswith("https://") and model and key):
            parser.error("Qwen requires an HTTPS base URL, model identifier and project .env key.")
        if any(out.iterdir()):
            parser.error("Use a fresh directory for the separate Qwen run.")
    else:
        url = "https://api.groq.com/openai/v1"
        model = settings["LLM_MODEL"]
        key = settings["GROQ_API_KEY"]
    with (HERE / "cases.csv").open(newline="") as f:
        cases = list(csv.DictReader(f))
    with start_tracing(ROOT / ".env", out / "trace.jsonl") as tracer, OpenAI(
        base_url=url, api_key=key, timeout=90,
    ) as client:
        for case in cases:
            target = out / (case["id"] + ".json")
            if target.exists():
                continue
            with tracer.start_as_current_span("final.scenario") as span:
                span.set_attribute("scenario.id", case["id"])
                record = dict(case=case, provider=args.provider, host=client.base_url.host,
                              model=model, trace_id=f"{span.get_span_context().trace_id:032x}")
                try:
                    record.update(run(case, out / case["id"], client, model, tracer))
                except (AuthenticationError, PermissionDeniedError, NotFoundError) as exc:
                    raise SystemExit(f"Provider rejected access at {client.base_url.host} (HTTP {exc.status_code}).") from None
                except Exception as exc:
                    record["execution_error"] = type(exc).__name__
                target.write_text(json.dumps(record, indent=2) + "\n", encoding="utf-8")
                print(case["id"], record.get("execution_error") or record["final"]["status"], flush=True)


if __name__ == "__main__":
    main()

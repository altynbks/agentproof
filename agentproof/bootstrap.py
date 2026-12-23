"""Initialize the development register and trace real input discovery."""

import argparse
import csv
import sqlite3
from contextlib import closing
from pathlib import Path

from pypdf import PdfReader

from .tracing import start_tracing

ROOT = Path(__file__).resolve().parents[1]


def initialize(database: Path, data: Path, tracer):
    database.parent.mkdir(parents=True, exist_ok=True)
    with tracer.start_as_current_span("register.initialize") as span:
        with closing(sqlite3.connect(database)) as connection, connection:
            connection.execute("PRAGMA foreign_keys = ON")
            connection.executescript(Path(__file__).with_name("schema.sql").read_text())
            with (data / "purchase_orders.csv").open(newline="") as stream:
                orders = list(csv.DictReader(stream))
            connection.executemany(
                "INSERT INTO purchase_orders VALUES (:po_number, :supplier, :amount_cents)"
                " ON CONFLICT(po_number) DO NOTHING",
                orders,
            )
            span.set_attribute("order.count", connection.execute(
                "SELECT count(*) FROM purchase_orders"
            ).fetchone()[0])

    for path in sorted((data / "invoices").glob("*.pdf")):
        with tracer.start_as_current_span("document.inspect") as span:
            reader = PdfReader(path)
            text = "\n".join(page.extract_text() for page in reader.pages)
            if not text.strip():
                raise ValueError(f"No selectable text in {path.name}")
            span.set_attribute("document.name", path.name)
            span.set_attribute("document.characters", len(text))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--database", type=Path, default=ROOT / "var/register.sqlite")
    parser.add_argument("--trace", type=Path, default=ROOT / "var/bootstrap.jsonl")
    args = parser.parse_args()
    with start_tracing(ROOT / ".env", args.trace) as tracer:
        with tracer.start_as_current_span("agentproof.bootstrap") as span:
            initialize(args.database, ROOT / "data", tracer)
            trace_id = span.get_span_context().trace_id
    print(f"Register: {args.database}\nLocal trace: {args.trace}\nTrace ID: {trace_id:032x}")


if __name__ == "__main__":
    main()

"""Run the invoice workspace on a hosting platform."""

import os

import uvicorn

from .bootstrap import ROOT, initialize
from .review import create_app
from .tracing import start_tracing


def main():
    database = ROOT / "var/register.sqlite"
    with start_tracing(ROOT / ".env", ROOT / "var/review.jsonl") as tracer:
        initialize(database, ROOT / "data", tracer)
        uvicorn.run(create_app(database, ROOT / "data/invoices", tracer=tracer),
                    host="0.0.0.0", port=int(os.environ.get("PORT", "8000")))


if __name__ == "__main__":
    main()

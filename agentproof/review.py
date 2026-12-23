"""Local manual review for an initialized register."""

import argparse
from pathlib import Path
from typing import Literal

import uvicorn
from fastapi import FastAPI, Request
from fastapi.responses import HTMLResponse
from fastapi.templating import Jinja2Templates

from .bootstrap import ROOT
from .verification import verify


def create_app(database, directory, tracer=None):
    app = FastAPI()
    templates = Jinja2Templates(directory=str(Path(__file__).with_name("templates")))

    def render(request, result):
        status = 200
        if result.get("error"):
            status = 409 if result["documents"] else 503
        return templates.TemplateResponse(request=request, name="review.html",
                                          context={"result": result}, status_code=status)

    @app.get("/batches/{batch}/review", response_class=HTMLResponse)
    def review(request: Request, batch: int):
        return render(request, verify(database, batch, directory, tracer))

    @app.post("/batches/{batch}/review/{name}/{action}", response_class=HTMLResponse)
    def decide(request: Request, batch: int, name: str, action: Literal["approved", "rejected"], evidence: str):
        return render(request, verify(database, batch, directory, tracer, decision=(name, action, evidence)))

    return app


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--database", type=Path, default=ROOT / "var/register.sqlite")
    parser.add_argument("--invoices", type=Path, default=ROOT / "data/invoices")
    args = parser.parse_args()
    from .tracing import start_tracing
    with start_tracing(ROOT / ".env", ROOT / "var/review.jsonl") as tracer:
        uvicorn.run(create_app(args.database, args.invoices, tracer=tracer), host="127.0.0.1")


if __name__ == "__main__":
    main()

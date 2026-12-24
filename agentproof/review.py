"""Local invoice batch workspace."""

import argparse
import json
import sqlite3
from contextlib import closing
from pathlib import Path
from threading import Lock
from typing import Literal

import uvicorn
from dotenv import dotenv_values
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, HTMLResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from opentelemetry import trace

from .bootstrap import ROOT
from .agent import run_configured
from .verification import connect, verify


def create_app(database, directory, tracer=None, *, fault_override=None):
    app = FastAPI()
    tracer = tracer or trace.get_tracer(__name__)
    running = Lock()
    templates = Jinja2Templates(directory=str(Path(__file__).with_name("templates")))
    app.mount("/static", StaticFiles(directory=Path(__file__).with_name("static")), name="static")

    def fault(settings):
        return settings.get("FAULT_DROP_FILE") if fault_override is None else fault_override

    def workspace(request, error=None, status=200):
        files = sorted(path.name for path in directory.glob("*.pdf") if path.is_file())
        batches = []
        try:
            with closing(connect(database)) as db:
                batches = db.execute("SELECT id, created_at FROM batches ORDER BY id DESC").fetchall()
        except sqlite3.Error:
            error, status = "Register unavailable. Batch completion cannot be confirmed.", 503
        return templates.TemplateResponse(request=request, name="workspace.html", status_code=status,
            context={"files": files, "batches": batches, "fault": fault(dotenv_values(ROOT / ".env")),
                     "running": running.locked(), "error": error})

    @app.get("/", response_class=HTMLResponse)
    def home(request: Request):
        return workspace(request)

    @app.get("/design-preview", response_class=HTMLResponse)
    def design_preview(request: Request):
        return templates.TemplateResponse(request=request, name="design-preview.html")

    def check_origin(request):
        if request.headers.get("origin") not in (None, str(request.base_url).rstrip("/")):
            raise HTTPException(403, "Cross-origin submission")

    @app.post("/batches")
    def launch(request: Request):
        check_origin(request)
        if not running.acquire(blocking=False):
            return workspace(request, "A batch is already running.", 409)
        try:
            settings = dotenv_values(ROOT / ".env")
            batch, _, _, _ = run_configured(database, directory, settings, tracer, fault(settings))
        except ValueError as exc:
            error = str(exc)
        except Exception as exc:
            error = f"Batch run interrupted ({type(exc).__name__}). Check the register and local trace."
        else:
            return RedirectResponse(request.url_for("review", batch=batch), status_code=303)
        finally:
            running.release()
        return workspace(request, error, 503)

    def render(request, result):
        status = 200
        if result.get("error"):
            status = 409 if result["documents"] else 503
        report, initial, retries = None, {}, {}
        if result["documents"]:
            try:
                with closing(connect(database)) as db:
                    ident = (result["batch_id"],)
                    report = db.execute("SELECT agent_report FROM batches WHERE id=?", ident).fetchone()[0]
                    retries = dict(db.execute("SELECT source_file,retry_count FROM documents WHERE batch_id=?", ident))
                    if db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='first_checks'").fetchone():
                        row = db.execute("SELECT result FROM first_checks WHERE batch_id=?", ident).fetchone()
                        if row:
                            initial = {r["source_file"]: r for r in json.loads(row[0])["documents"]}
            except (sqlite3.Error, ValueError, KeyError, TypeError):
                result = dict(result, status="unconfirmed", error="Register details unavailable.")
                status = 503
        return templates.TemplateResponse(request=request, name="review.html", status_code=status,
            context={"result": result, "report": report, "initial": initial, "retries": retries})

    @app.get("/batches/{batch}/review", response_class=HTMLResponse)
    def review(request: Request, batch: int):
        if running.locked():
            return workspace(request, "Processing invoices. Open the batch when the run finishes.", 409)
        return render(request, verify(database, batch, directory, tracer))

    @app.get("/batches/{batch}/documents/{name}")
    def document(batch: int, name: str):
        path = (directory / name).resolve()
        if path.parent != directory.resolve() or path.suffix.lower() != ".pdf" or not path.is_file():
            raise HTTPException(404, "Source PDF unavailable")
        try:
            with closing(connect(database)) as db:
                known = db.execute("SELECT 1 FROM documents WHERE batch_id=? AND source_file=?", (batch, name)).fetchone()
        except sqlite3.Error:
            raise HTTPException(503, "Register unavailable") from None
        if not known:
            raise HTTPException(404, "Unknown batch document")
        return FileResponse(path, media_type="application/pdf")

    @app.post("/batches/{batch}/review/{name}/{action}", response_class=HTMLResponse)
    def decide(request: Request, batch: int, name: str, action: Literal["approved", "rejected"], evidence: str):
        check_origin(request)
        if running.locked():
            return workspace(request, "Processing invoices. Review decisions are available after the run.", 409)
        return render(request, verify(database, batch, directory, tracer, decision=(name, action, evidence)))

    return app


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--database", type=Path, default=ROOT / "var/register.sqlite")
    parser.add_argument("--invoices", type=Path, default=ROOT / "data/invoices")
    parser.add_argument("--fault-drop-file", help="Override FAULT_DROP_FILE for launches from this workspace")
    parser.add_argument("--port", type=int, default=8000)
    args = parser.parse_args()
    from .tracing import start_tracing
    with start_tracing(ROOT / ".env", ROOT / "var/review.jsonl") as tracer:
        uvicorn.run(create_app(args.database, args.invoices, tracer=tracer, fault_override=args.fault_drop_file),
                    host="127.0.0.1", port=args.port)


if __name__ == "__main__":
    main()

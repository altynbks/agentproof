"""Local invoice batch workspace."""

import argparse
import json
import sqlite3
from contextlib import closing
from pathlib import Path
from queue import Empty, Queue
from tempfile import mkdtemp
from threading import Lock, Thread
from typing import Literal

import uvicorn
from .config import read_settings as dotenv_values
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, HTMLResponse, RedirectResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from opentelemetry import trace

from .bootstrap import ROOT, initialize
from .agent import run_configured
from .desk_events import listener
from .desk_actions import act as desk_act, history as desk_history
from .verification import connect, pdf_fields, verify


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
        history_available = True
        try:
            with closing(connect(database)) as db:
                batches = db.execute("""
                    SELECT b.id, b.created_at, b.status,
                        (SELECT COUNT(*) FROM documents d WHERE d.batch_id=b.id) AS invoice_count,
                        (SELECT COUNT(*) FROM register_entries r WHERE r.batch_id=b.id
                         AND r.disposition='review' AND r.decision IS NULL) AS review_count
                    FROM batches b ORDER BY b.id DESC
                """).fetchall()
        except sqlite3.Error:
            history_available = False
            error, status = "Register unavailable. Batch completion cannot be confirmed.", 503
        return templates.TemplateResponse(request=request, name="workspace.html", status_code=status,
            context={"files": files, "batches": batches, "history_available": history_available,
                     "fault": fault(dotenv_values(ROOT / ".env")),
                     "running": running.locked(), "error": error})

    @app.get("/", response_class=HTMLResponse)
    def home(request: Request):
        return workspace(request)

    @app.get("/sources/{name}")
    def source_document(name: str):
        path = (directory / name).resolve()
        if path.parent != directory.resolve() or path.suffix.lower() != ".pdf" or not path.is_file():
            raise HTTPException(404, "Source PDF unavailable")
        return FileResponse(path, media_type="application/pdf")

    demo = Path(__file__).with_name("static") / "demo"
    demo_fault = "invoice-3.pdf"

    def attach_evidence(register, result):
        if not result["documents"]:
            return
        with closing(connect(register)) as db:
            for item in result["documents"]:
                name = item["source_file"]
                source = pdf_fields(demo / name)
                row = db.execute(
                    """SELECT invoice_number, supplier, amount_cents, po_number FROM register_entries
                    WHERE batch_id=? AND source_file=?""", (result["batch_id"], name)
                ).fetchone()
                order = db.execute("SELECT * FROM purchase_orders WHERE po_number=?",
                                   (source["po_number"],)).fetchone()
                item["register"] = dict(row) if row is not None else {}
                item["order"] = dict(order) if order is not None else {}
                item["history"] = desk_history(db, result["batch_id"], name)

    @app.get("/design-preview", response_class=HTMLResponse)
    def design_preview(request: Request):
        invoices = [dict(source=path.name, **pdf_fields(path)) for path in sorted(demo.glob("*.pdf"))]
        fault_invoice = next((item["invoice_number"] for item in invoices if item["source"] == demo_fault), None)
        return templates.TemplateResponse(request=request, name="design-preview.html",
                                          context={"invoices": invoices, "fault_invoice": fault_invoice})

    @app.post("/design-preview/run")
    def run_desk(request: Request):
        check_origin(request)
        if not running.acquire(blocking=False):
            raise HTTPException(409, "A batch is already running")
        events = Queue()

        def work():
            try:
                folder = ROOT / "var" / "desk-runs"
                folder.mkdir(parents=True, exist_ok=True)
                register = Path(mkdtemp(dir=folder)) / "register.sqlite"
                initialize(register, demo, tracer)

                def send(kind, payload):
                    if kind == "check":
                        try:
                            attach_evidence(register, payload["result"])
                        except (sqlite3.Error, OSError, ValueError):
                            pass
                    events.put({"kind": kind, **payload})

                token = listener.set(send)
                try:
                    batch, _, _, result = run_configured(
                        register, demo, dotenv_values(ROOT / ".env"), tracer, demo_fault
                    )
                finally:
                    listener.reset(token)
                send("done", {"status": result["status"], "run": register.parent.name, "batch": batch})
            except Exception as exc:
                events.put({"kind": "error", "text": f"Unconfirmed. Batch interrupted ({type(exc).__name__})."})
            finally:
                running.release()
                events.put(None)

        Thread(target=work, daemon=True).start()

        def stream():
            while True:
                try:
                    event = events.get(timeout=10)
                except Empty:
                    yield ": keep-alive\n\n"
                    continue
                if event is None:
                    break
                yield f"data: {json.dumps(event)}\n\n"

        return StreamingResponse(stream(), media_type="text/event-stream",
                                 headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})

    @app.post("/design-preview/{run}/{batch}/{name}/{action}")
    def decide_desk(request: Request, run: str, batch: int, name: str,
                    action: Literal["approved", "rejected"], evidence: str):
        check_origin(request)
        if not run.isascii() or not run.replace("_", "").isalnum():
            raise HTTPException(404, "Unknown demo run")
        register = ROOT / "var" / "desk-runs" / run / "register.sqlite"
        result = verify(register, batch, demo, tracer, decision=(name, action, evidence))
        attach_evidence(register, result)
        return result

    @app.post("/design-preview/{run}/{batch}/{name}/actions/{action}")
    def act_on_desk(request: Request, run: str, batch: int, name: str,
                    action: Literal["corrected", "sent_to_review"], evidence: str):
        check_origin(request)
        if not run.isascii() or not run.replace("_", "").isalnum():
            raise HTTPException(404, "Unknown demo run")
        register = ROOT / "var" / "desk-runs" / run / "register.sqlite"
        try:
            result = desk_act(register, batch, demo, name, action, evidence)
            for item in result["documents"]:
                item.pop("snapshot", None)
            attach_evidence(register, result)
        except ValueError as exc:
            raise HTTPException(409, str(exc)) from exc
        except (sqlite3.Error, OSError) as exc:
            raise HTTPException(503, "Register or source unavailable. Batch remains unconfirmed.") from exc
        return result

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

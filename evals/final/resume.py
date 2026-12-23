"""Resume only provider-limited cases, preserving the original attempt."""

import argparse
import json
import re
import shutil
import time
from pathlib import Path
from tempfile import mkdtemp

from dotenv import dotenv_values
from openai import OpenAI, RateLimitError

from agentproof.bootstrap import ROOT
from agentproof.tracing import start_tracing
from .run import run


def wait_for_quota(create):
    def paced(**kwargs):
        while True:
            try:
                return create(**kwargs)
            except RateLimitError as exc:
                delay = exc.response.headers.get("retry-after")
                if delay and re.fullmatch(r"[\d.]+", delay):
                    seconds = float(delay)
                else:
                    match = re.search(r"try again in (?:(\d+)h)?(?:(\d+)m)?([\d.]+)s", str(exc))
                    if not match:
                        raise
                    hours, minutes, secs = match.groups()
                    seconds = 3600 * int(hours or 0) + 60 * int(minutes or 0) + float(secs)
                print(f"Provider quota wait: {seconds:.0f}s", flush=True)
                time.sleep(max(1, seconds) + 2)
    return paced


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("destination", type=Path)
    args = parser.parse_args()
    args.destination.mkdir(parents=True, exist_ok=True)
    settings = dotenv_values(ROOT / ".env")
    with start_tracing(ROOT / ".env", args.destination / "trace.jsonl") as tracer, OpenAI(
        api_key=settings["GROQ_API_KEY"], base_url="https://api.groq.com/openai/v1", timeout=90,
    ) as client:
        client.chat.completions.create = wait_for_quota(client.chat.completions.create)
        for path in sorted(args.source.glob("F*.json")):
            dest = args.destination / path.name
            if dest.exists():
                continue
            old = json.loads(path.read_text(encoding="utf-8"))
            if old.get("execution_error") != "RateLimitError":
                shutil.copyfile(path, dest)
                continue
            case = old["case"]
            with tracer.start_as_current_span("final.scenario") as span:
                span.set_attribute("scenario.id", case["id"])
                record = dict(case=case, model=old["model"], trace_id=f"{span.get_span_context().trace_id:032x}")
                # An interrupted attempt may have committed partial drafts. Keep it
                # for inspection and start the next attempt with an empty register.
                attempt = Path(mkdtemp(prefix=case["id"] + "-", dir=args.destination))
                record.update(run(case, attempt / "work", client, old["model"], tracer))
                dest.write_text(json.dumps(record, indent=2) + "\n", encoding="utf-8")
                print(case["id"], record["final"]["status"], flush=True)


if __name__ == "__main__":
    main()

"""Capture Accounting desk at the two demo sizes with Playwright."""

import argparse
import json
from pathlib import Path

from playwright.sync_api import sync_playwright

SIZES = ((1920, 1080), (1366, 768))
READY = "document.querySelector('#pdf-page')?.dataset.ready === 'true'"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:8000/design-preview")
    parser.add_argument("--out", type=Path, default=Path("docs/screenshots/desk"))
    parser.add_argument("--live", action="store_true", help="Run the configured LLM batch once")
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    errors = []
    captured = []
    status = None

    with sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        page = browser.new_page(viewport={"width": SIZES[0][0], "height": SIZES[0][1]})
        page.on("pageerror", lambda error: errors.append(f"page: {error}"))
        page.on("console", lambda message: errors.append(f"console: {message.text}")
                if message.type == "error" else None)
        page.on("requestfailed", lambda request: errors.append(f"request: {request.url}"))
        page.on("response", lambda response: errors.append(f"HTTP {response.status}: {response.url}")
                if response.status >= 400 else None)
        page.goto(args.url, wait_until="networkidle")
        page.wait_for_function(READY, timeout=60000)
        page.evaluate("document.fonts.ready")

        def capture(state, size):
            width, height = size
            page.set_viewport_size({"width": width, "height": height})
            page.evaluate("window.scrollTo(0, 0)")
            name = f"{state}-{width}x{height}.png"
            image = page.screenshot()
            if state == "missing" and not page.locator(".missing").count():
                return
            (args.out / name).write_bytes(image)
            captured.append(name)

        for size in SIZES:
            capture("ready", size)
        if args.live:
            page.locator("#run").click()
            page.wait_for_function(
                "document.querySelector('.missing') || !document.querySelector('#run').disabled",
                timeout=300000,
            )
            if page.locator(".missing").count():
                page.wait_for_function(f"({READY}) || !document.querySelector('.missing')")
                # Capture the visible discrepancy while the real event is paused.
                for size in SIZES:
                    if not page.locator(".missing").count():
                        break
                    capture("missing", size)
            page.wait_for_function("!document.querySelector('#run').disabled", timeout=300000)
            status = page.locator("#run-status").inner_text()
            for size in SIZES:
                capture("after-run", size)
        browser.close()

    report = {"screenshots": captured, "console_and_request_errors": errors, "run_status": status}
    (args.out / "capture-report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2))
    return 1 if errors or (args.live and status != "Verified") else 0


if __name__ == "__main__":
    raise SystemExit(main())

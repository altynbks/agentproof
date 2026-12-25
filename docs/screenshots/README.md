# Accounting desk visual checks

## Financial workspace

| State | 1366×768 | 1920×1080 |
| --- | --- | --- |
| Ready | [Screenshot](financial-desk/ready-1366x768.png) | [Screenshot](financial-desk/ready-1920x1080.png) |
| Amount mismatch | [Screenshot](financial-desk/discrepancy-1366x768.png) | [Screenshot](financial-desk/discrepancy-1920x1080.png) |

The mismatch captures use the demo PDFs and an offline agent fixture. The
fixture submits drafts through the actual tools and introduces a USD 1.00
draft discrepancy for Meridian Packaging. The real SQLite verifier reports
the difference through SSE after recovering the missing Cedar Print Works draft.

The [site-check contact sheet](financial-desk/site-check.jpg) and
[report](financial-desk/site-check.json) cover Chromium and WebKit at both
desktop sizes, 768px and 390px, plus reduced motion. These checks ran in
headless browsers.

## Previous reconciliation workspace

The reconciliation workspace is captured before a batch starts at
[1920×1080](desk/reconciliation-1920x1080.png) and
[1366×768](desk/reconciliation-1366x768.png). The selected row opens the
Northline Paper Co. source invoice beside the register.

## Earlier workspace

The navy scene with the graphite holder and aluminum clip is available at
[1920×1080](desk/navy-1920x1080.png) and [1366×768](desk/navy-1366x768.png).

The earlier aluminum holder study is available at [1920×1080](desk/holder-1920x1080.png)
and [1366×768](desk/holder-1366x768.png).

The previous static workspace is available at [1920×1080](desk/industrial-1920x1080.png)
and [1366×768](desk/industrial-1366x768.png).

The earlier [desk captures](desk/) show the ready, missing-draft and verified states at
1920×1080 and 1366×768. The live captures used the configured Groq provider,
the real demo PDFs and the SQLite verifier. The [capture report](desk/capture-report.json)
records the final status and browser errors.

The earlier [site-check contact sheet](site-check/sheet.jpg) and
[report](site-check/report.json) cover Chromium and WebKit at desktop, tablet
and phone widths, plus reduced motion. The installed site-check script runs
with the two requested desktop heights through a small local wrapper. The
headless checks do not measure physical-device GPU performance.

## Reproduce

Start the app from the project environment

~~~powershell
.venv\Scripts\python -m agentproof.review
~~~

In a separate QA environment, install Playwright and Pillow, then install the
browsers

~~~powershell
python -m venv var/site-check-venv
var\site-check-venv\Scripts\python -m pip install playwright pillow
var\site-check-venv\Scripts\python -m playwright install chromium webkit
~~~

With the site-check skill installed at its default location, run

~~~powershell
var\site-check-venv\Scripts\python scripts/run_site_check.py http://127.0.0.1:8000/design-preview --out var/site-check-results --widths 1920,1366,768,390 --browser both --ready "document.querySelector('#pdf-page')?.dataset.ready === 'true'"
var\site-check-venv\Scripts\python scripts/capture_desk.py --url http://127.0.0.1:8000/design-preview --out var/desk-captures
~~~

Use `--skill-script` to point to a different installation of site-check.
The `--live` flag calls the configured LLM and may consume API quota. Omit it
to capture only the initial state.

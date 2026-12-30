# AgentProof

**Future AGI Hacks · Track 1 · Real Business Problems**

An accounts payable agent can report that every invoice was saved while the
register contains fewer drafts. AgentProof checks the source PDFs against the
SQLite register and purchase orders before confirming the batch.

## How it works

1. A single tool-calling agent reads invoice text, looks up purchase orders and
   saves drafts or requests human review.
2. Deterministic verification independently reads each PDF and checks invoice
   number, supplier, amount and PO against the register and order. It checks
   duplicates within the batch and across previous batches.
3. A missing write is retried once. The entire batch is checked again. Wrong
   amounts, missing orders and duplicates go to manual review. Approve and Reject
   decisions are saved. Pending cases and an unavailable register prevent
   confirmation.

The agent's report can contain hallucinations about saved records. AgentProof
reads actual rows and PDF labels to detect those errors. The verifier uses no
LLM. Amounts are stored as integer USD cents.

## Stack

Python 3.12, FastAPI, Jinja2, SQLite, pypdf, OpenAI SDK tool calling,
`fi-instrumentation-otel` and `traceai-openai`. The app supports OpenAI and Groq.
Evaluation uses `agent-learning-kit==0.3.8` in a separate environment.
The MVP processes text PDFs and excludes OCR, payments and accounting integrations.

## Install and run

From the repository root in PowerShell

```powershell
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
Copy-Item .env.example .env
```

Edit the local `.env`. For Groq set `LLM_PROVIDER=groq`,
`LLM_MODEL=openai/gpt-oss-120b` and `GROQ_API_KEY`. For OpenAI set
`LLM_PROVIDER=openai`, your available model ID and `OPENAI_API_KEY`.
For Qwen via Alem set `LLM_PROVIDER=qwen`, `LLM_MODEL=qwen3-8` and
`QWEN_API_KEY` in `.env`. `QWEN_BASE_URL` defaults to `https://llm.alem.ai/v1`.
The existing `qwen` key entry is also accepted.
Keep credentials in `.env`. For Future AGI cloud tracing also set
`FI_API_KEY`, `FI_SECRET_KEY` and `FI_PROJECT_NAME`. Without those keys,
spans are saved locally.

```powershell
.venv\Scripts\python -m agentproof.bootstrap
.venv\Scripts\python -m agentproof.review
```

Open [Invoice batches](http://127.0.0.1:8000/), then select **Run batch**.
The result page shows the agent report, each PDF's verification status and
expected and actual values for discrepancies. Select a filename to open the PDF.
Use Approve or Reject for pending reviews.

Open [Accounting desk](http://127.0.0.1:8000/design-preview) and select
**Run demo batch** to see the animated demo. Each run creates a fresh register
in `var/desk-runs/` and uses the five demo PDFs with the one-time save fault
enabled. **Table view** presents the same register in a flat layout. Desktop
motion follows save, verification and retry events from the server.
See the [Accounting desk screenshots and site-check report](docs/screenshots/README.md).

For a lost-write demo, initialize a fresh register and start the workspace with
the fault enabled

```powershell
.venv\Scripts\python -m agentproof.bootstrap --database var/demo.sqlite
.venv\Scripts\python -m agentproof.review --database var/demo.sqlite --fault-drop-file cobalt-office.pdf
```

The save tool acknowledges the first write for that file without inserting it.
The page shows the fault setting and preserves the first-check discrepancy after
retry. Use a fresh database filename for each clean demo. Reusing the same
invoices in an existing register exercises cross-batch duplicate detection.

## Tests and evidence

```powershell
.venv\Scripts\python -m pytest -q
```

The 10 development scenarios cover clean processing, dropped writes, failed
retry, wrong amounts, missing orders, duplicates, invalid PDFs and an unavailable
register. Tests use temporary SQLite registers and scripted model responses.

The separate [Alem Qwen evaluation](evals/final/results/alem-qwen.md) used
model ID `qwen3-8`. On 20 frozen synthetic scenarios the baseline scored 11/20
with 9 false confirmations. AgentProof scored 20/20 with 0 false confirmations.
Both arms shared the same initial agent run. Baseline reports were manually
classified using the fixed rubric. The upstream checkpoint mapping was not
independently verified. See [full results](evals/final/results/alem-qwen.json)
and the [evaluation protocol](evals/final/README.md). Groq's initial results
were affected by quota limits.

Local spans are in `var/agent.jsonl` and `var/review.jsonl`. The
[stage 3 trace](docs/traces/stage-3-demo.json) records a lost write and retry.
With cloud credentials configured, find the corresponding trace in the Future AGI
Observe project. Cloud delivery requires separate verification.

## Demo script · 2–3 minutes

1. **0:00–0:30** Open the workspace with the test fault enabled. Show the five
   PDFs and explain the risk of trusting a completion report.
2. **0:30–1:15** Select Run batch. Show the agent report and the first missing
   entry for `cobalt-office.pdf`.
3. **1:15–2:00** Show the retry and final confirmed status. Open the PDF and
   inspect the expected and actual values.
4. **2:00–2:30** Show the evaluation results and the trace with the save,
   verification and retry spans.

### Future AGI screenshots to capture

- Observe trace tree with model and tool spans.
- First `batch.verify` span showing the missing entry.
- `document.retry` and the second successful verification.
- Evaluation results showing 20/20 and zero false confirmations, with the
  [local evaluation report](evals/final/results/alem-qwen.md) as supporting evidence.

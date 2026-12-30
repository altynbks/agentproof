<p align="center">
  <img src="docs/brand/hero.svg" alt="AgentProof — independent invoice verification" width="100%">
</p>

<p align="center">
  <strong>Verify the register before confirming the batch.</strong><br>
  Future AGI Hacks · Track 1 · Real Business Problems
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Python-3.12-3776AB?style=flat&amp;logo=python&amp;logoColor=white" alt="Python 3.12">
  <img src="https://img.shields.io/badge/FastAPI-0.168.4-009688?style=flat&amp;logo=fastapi&amp;logoColor=white" alt="FastAPI 0.168.4">
  <img src="https://img.shields.io/badge/SQLite-3-087EA4?style=flat&amp;logo=sqlite&amp;logoColor=white" alt="SQLite 3">
  <img src="https://img.shields.io/badge/OpenAI-SDK-16856B?style=flat&amp;logo=openai&amp;logoColor=white" alt="OpenAI SDK">
  <img src="https://img.shields.io/badge/Future%20AGI-Tracing-7950D8?style=flat" alt="Future AGI tracing">
  <img src="https://img.shields.io/badge/Tests-33%20passed-238636?style=flat&amp;logo=pytest&amp;logoColor=white" alt="33 tests passed">
</p>

<p align="center">
  <a href="https://youtu.be/fqxW3ysv59A"><strong>▶ Watch video demo</strong></a> ·
  <a href="#demo">Demo</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#evaluation">Evaluation</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#evidence-and-tracing">Evidence</a>
</p>

---

An accounts payable agent can report that every invoice was saved while the register contains fewer drafts. AgentProof independently reads the source PDFs, purchase orders and SQLite rows before confirming a batch. It retries a missing write once and routes unresolved discrepancies to an accountant.

## Demo

**[▶ Watch the AgentProof video demo](https://youtu.be/fqxW3ysv59A)**

<p align="center">
  <img src="docs/screenshots/financial-desk/discrepancy-1920x1080.png" alt="Accounting desk showing a one-dollar discrepancy, source PDF and independent check" width="100%">
</p>

The desk shows a USD 1.00 amount mismatch alongside the source PDF. The first check also records a missing draft that was recovered on retry. This screenshot uses synthetic invoices and an offline agent fixture.

[Ready state](docs/screenshots/financial-desk/ready-1920x1080.png) · [Screenshot checks](docs/screenshots/README.md) · [2–3 minute demo script](#demo-script)

## How it works

```mermaid
flowchart LR
    PDF[Source PDFs] --> Agent[Tool-calling agent]
    Agent --> PO[Purchase order lookup]
    Agent --> Register[SQLite register]
    PDF --> Check[Independent verification]
    PO --> Check
    Register --> Check
    Check -->|All checks pass| Confirm[Confirmed]
    Check -->|Missing write| Retry[Retry once]
    Retry --> Register
    Check -->|Unresolved discrepancy| Review[Human review]
```

- The agent extracts invoice number, supplier, amount and purchase order, then saves a draft or requests review.
- The deterministic verifier reads PDF labels and actual register rows. It checks the purchase order and detects supplier/invoice duplicates across batches.
- A missing write is retried once, followed by a full batch check. Wrong amounts, missing orders and duplicates require human review.
- Approve and Reject decisions are persisted. An unavailable register or unresolved case keeps the batch unconfirmed.

Amounts are stored as integer USD cents. The MVP accepts text PDFs and excludes OCR, payments and accounting-system integrations.

## Evaluation

The frozen [20-scenario evaluation](evals/final/README.md) compares the same initial agent run with and without independent verification.

| Arm | Correct scenarios | False confirmations |
| --- | ---: | ---: |
| Agent baseline | 11/20 | 9 |
| AgentProof | 20/20 | 0 |

The [Alem Qwen results](evals/final/results/alem-qwen.md) used model ID `qwen3-8`. Baseline reports were manually classified using the fixed rubric. The upstream checkpoint mapping was not independently verified. These results describe synthetic scenarios and do not establish production accuracy.

[Full measured results](evals/final/results/alem-qwen.json)

## Quick start

Use Python 3.12. From the repository root in PowerShell

```powershell
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
Copy-Item .env.example .env
```

Configure the local `.env` with your provider and model. For OpenAI set `LLM_PROVIDER=openai`, `LLM_MODEL` and `OPENAI_API_KEY`. For Groq use `LLM_PROVIDER=groq`, `LLM_MODEL=openai/gpt-oss-120b` and `GROQ_API_KEY`. For Qwen via Alem use `LLM_PROVIDER=qwen`, `LLM_MODEL=qwen3-8` and `QWEN_API_KEY`. `QWEN_BASE_URL` defaults to `https://llm.alem.ai/v1`.

```powershell
.venv\Scripts\python -m agentproof.bootstrap
.venv\Scripts\python -m agentproof.review
```

Open [Invoice batches](http://127.0.0.1:8000/) or [Accounting desk](http://127.0.0.1:8000/design-preview). The desk supports a table view and shows source PDFs, expected and actual values, and review decisions.

### Lost-write demo

Start with a fresh database to demonstrate the fault

```powershell
.venv\Scripts\python -m agentproof.bootstrap --database var/demo.sqlite
.venv\Scripts\python -m agentproof.review --database var/demo.sqlite --fault-drop-file cobalt-office.pdf
```

The save tool acknowledges the first write for the selected file without inserting it. The UI preserves the first discrepancy and shows the retry. Use a new database filename for each clean run. Reusing invoices in an existing register exercises cross-batch duplicate detection.

## Stack and tests

Python 3.12 · FastAPI · Jinja2 · SQLite · pypdf · OpenAI SDK tool calling · Future AGI tracing

```powershell
.venv\Scripts\python -m pytest -q
```

The 10 development scenarios cover clean processing, dropped writes, failed retry, wrong amounts, missing orders, duplicates, invalid PDFs and an unavailable register. Tests use temporary SQLite registers and scripted model responses. Evaluation uses `agent-learning-kit==0.3.8` in a separate environment.

## Evidence and tracing

- [Stage 3 trace](docs/traces/stage-3-demo.json) records a lost write and retry.
- [Evaluation protocol](evals/final/README.md) describes the frozen comparison.
- [Fixes](docs/FIXES.md) records defects found through traces or evaluations.

Set `FI_API_KEY`, `FI_SECRET_KEY` and `FI_PROJECT_NAME` in `.env` for Future AGI cloud tracing. Without those keys, spans are saved locally in `var/agent.jsonl` and `var/review.jsonl`. Cloud delivery requires separate verification.

## Demo script

| Time | Show |
| --- | --- |
| 0:00–0:30 | Open the desk and explain the risk of trusting a completion report. |
| 0:30–1:15 | Run the batch with the test fault enabled. Show the agent report and missing draft. |
| 1:15–2:00 | Show the retry, final status and source PDF comparison. |
| 2:00–2:30 | Show the evaluation and the save, verification and retry spans. |

### Future AGI screenshots to capture

- Observe trace tree with model and tool spans.
- First `batch.verify` span showing the missing entry.
- `document.retry` and the second successful verification.
- Evaluation results showing 20/20 and zero false confirmations, supported by the [local report](evals/final/results/alem-qwen.md).

# AgentProof

Future AGI Hacks · Track 1, Real Business Problems.

Stage 1 provides a clean register and a synthetic invoice batch for an accounts
payable agent. The register starts with five purchase orders and zero drafts.
The five selectable-text PDFs use three layouts. All amounts are in USD and
the register stores integer cents.

## Run stage 1

From the repository root in PowerShell with Python 3.12 installed:

```powershell
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
Copy-Item .env.example .env
.venv\Scripts\python -m agentproof.bootstrap
.venv\Scripts\python -m pytest -q
```

Bootstrap initializes `var/register.sqlite`, preserves existing orders on reruns,
reads the PDFs, and appends spans to `var/bootstrap.jsonl`. See the captured
[first run](docs/traces/stage-1.jsonl). Its root contains one register span
and one inspection span per document.

For cloud tracing, fill in `FI_API_KEY` and `FI_SECRET_KEY` in the local
`.env` and rerun bootstrap. Look for the printed trace ID in the Observe
project named by `FI_PROJECT_NAME`. Local capture works with both keys blank.
This stage makes no model calls.

Purchase orders live in `data/purchase_orders.csv`. Test reference records
live in `tests/reference/` and are read only by the test suite.

## Run a clean agent batch

After bootstrap, set `OPENAI_API_KEY` in the project `.env`, choose the model
with `LLM_MODEL` (default `gpt-6-luna`) and leave `FAULT_DROP_FILE` blank.

To run with Groq, set `LLM_PROVIDER=groq`, `LLM_MODEL=openai/gpt-oss-120b`,
and `GROQ_API_KEY` in the same file. The agent uses Groq's Chat Completions
endpoint through the instrumented OpenAI SDK.

```powershell
.venv\Scripts\python -m agentproof.agent
```

The agent receives the selectable text and filename of each invoice, looks up
purchase orders, and calls a tool to save a draft or request review. Each run
creates a batch and prints its ID and the model's own report. Tool and model
spans are written to `var/agent.jsonl`. Batch status stays `unconfirmed`
pending independent verification. The offline tests use scripted model calls
and a temporary SQLite register.

## Verify, retry and review

On an existing stage-two installation, install the updated requirements and run
`python -m agentproof.bootstrap` once to add the review tables to the existing register.
Use the virtual environment's Python for the following commands.

```powershell
python -m agentproof.bootstrap --database var/demo.sqlite
python -m agentproof.agent --database var/demo.sqlite --fault-drop-file cobalt-office.pdf
python -m agentproof.review --database var/demo.sqlite
```

Use a new demo database for a clean batch. Reusing a register containing the
same invoices exercises cross-batch duplicate detection. Set `FAULT_DROP_FILE`
in `.env` or pass the one-run flag above to simulate one acknowledged, lost
write. The CLI prints the original report and independent verification results
before and after recovery. It exits with status 1 for an unconfirmed batch.

Visit `http://127.0.0.1:8000/batches/1/review` (use the printed batch ID).
For custom input directories, pass the same `--invoices` path to both commands.
The review page rereads the PDFs and the register. Approve and Reject close
a human handoff and preserve the original accounting values. A batch may finish
with a rejected invoice. A changed discrepancy requires a fresh decision.
Unreadable source documents or an unavailable register block confirmation.
Only missing writes with otherwise valid source data qualify for a single retry.

Run the ten development scenarios with `python -m pytest tests/test_development.py -v`.

## Web workspace

After bootstrap, start `python -m agentproof.review` and open
[Invoice batches](http://127.0.0.1:8000/). The launch page lists the configured
PDFs, the test fault setting and previous batches. **Run batch** uses the same
model, tools and recovery flow as the CLI. Keep the page open while it runs.

For a lost-write demo, start with a fresh initialized register and run
`python -m agentproof.review --database var/demo.sqlite --fault-drop-file cobalt-office.pdf`.
The batch page shows the stored agent report, the current independent check
for each PDF, and any first-check discrepancy repaired by retry. Select a
filename to open its PDF. Open the batch from history to review it again.
Runs recorded before stage 4 show current checks and any recorded retry
counts. First-check details are available for new runs.

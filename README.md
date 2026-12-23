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

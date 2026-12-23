@C:\Users\altyn\.codex\RTK.md

# AgentProof

Solo-developer MVP for Future AGI Hacks, Track 1 "Real Business Problems".
Submission deadline: January 7, 2027. Use English for code, UI and README.

An accountant starts a batch of supplier invoices (text PDFs). One tool-calling
OpenAI agent extracts invoice number, supplier, amount and purchase order,
looks up the order and writes a draft or hands the case to a human. AgentProof
reads the register directly before confirming completion.

Use Python 3.12, FastAPI, SQLite and HTML templates. Read LLM_MODEL from .env
(default gpt-6-luna). Keep keys only in .env and provide .env.example.
Store money as integer minor units. Exclude OCR, payments, accounting system
integrations and multi-agent workflows.

## Verification and recovery

- Verification is deterministic, uses no LLM and independently reads the PDF
  text at the relevant labels. Never trust the agent report or extracted values.
- Only tests and evaluations may read reference records.
- Never hard-code results. FAULT_DROP_FILE=<filename> makes the save tool
  acknowledge success once without inserting the row. The agent reports its
  own count from tool responses (5 of 5 in the demo). Show the fault in the UI.
- Every failed check or unavailable register means unconfirmed.
- Require exactly one draft or an explicit handoff per source. Compare invoice
  number, supplier, amount and PO with the PDF. Verify the PO exists and its
  supplier and amount match. Check supplier + invoice number across batches.
- Retry a missing invoice once and reverify the whole batch. Enforce unique
  (batch_id, source_file). Route wrong amounts, missing orders and duplicates
  to a human without automatic correction. Persist Approve / Reject decisions.
  Keep the batch unconfirmed while any case remains unresolved.

## Future AGI

Use fi-instrumentation-otel and traceai-openai from day one, with custom spans
for tools, verification and retry. Use agent-learning-kit==0.3.8 (fi.alk.evals)
for evaluations. Never install ai-evaluation in the same environment. Consult
docs.futureagi.com and report API differences. Record only actual defects
found through traces or evals and their fixes in docs/FIXES.md.

## Stage gates

Work one stage at a time. After each stage run tests, report results and changed
files, commit and wait for the developer's OK.

1. Database schema, five synthetic PDFs in two or three layouts, purchase
   orders, test reference and first trace.
2. Process a clean batch from PDF to SQLite with the agent.
3. Verification, retry and manual review. Ten development scenarios including
   a dropped write, duplicate, wrong amount, missing PO and unavailable register.
4. Web screen for launching a run, agent report and per-invoice results.
   On failure show the document and expected and actual values.
5. Twenty separate final scenarios. Do not tune code to them. Compare the
   unverified agent with AgentProof and save measured results. Target at least
   18/20 and zero false confirmations. If missed, limit automatic repair to
   rewriting a missing invoice and rerun.
6. README covering clean installation, track, stack, problem and how agent
   errors and hallucinations are caught. Include a 2–3 minute demo script and
   a list of Future AGI screenshots.

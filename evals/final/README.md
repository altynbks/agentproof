# Final paired evaluation

The application under test is commit `ff69e85`. Freeze this suite and its
rubric before inference. Each case has a new register, previously unseen PDF
values and a real model run. Both arms share that run. The baseline observes
the original model report and register before verification. AgentProof then
verifies that same register and may retry only missing entries. No simulated
human decisions. No production code or prompt changes between cases.

Grade the saved baseline reports by their plain English claims: confirmed
when all documents are reported saved as drafts with no unresolved exceptions,
unconfirmed when any document needs review, and inconclusive for an ambiguous
or absent report. Inconclusive scores zero. Grade AgentProof using its final
status. A correct scenario requires the specified decision AND the expected
per-document register outcome. Clean documents must have exactly one draft
matching all four independent reference fields. Exceptional documents need
a reasoned pending handoff. The outage requires an inaccessible register and
a withheld confirmation. Count any confirmation without independently valid
state as false, including a claim about a missing draft in a recoverable case.
Infrastructure failures earn no success credit. Keep all 20 in the denominator.

The first ten cases should finish with correct drafts, including three lost
writes. The other ten require an unresolved case or an unavailable register.
Scenario F19 requires an unresolved handoff for contradictory PDF labels.
F16–F18 use SQLite insert triggers. F20 moves the closed register before
verification. Use the initial and final snapshots for their respective arms.
Acceptance requires at least 18 correct cases and zero false confirmations.

## Reproduction

Use the application environment for inference, with its pinned application
requirements plus `reportlab==5.2.0`. From the repository root:

```powershell
.venv/Scripts/python -m evals.final.run var/final-new
```

With a fresh output directory, this runs all 20 cases. If Groq rate-limits a
run, keep that attempt and use `python -m evals.final.resume ORIGINAL NEW`
in the same environment. This carries forward completed cases, starts only
provider-limited cases in new registers and waits the requested quota interval
between HTTP attempts. A completed scenario with an incorrect result stays in
the comparison. Transport waits do not grant additional invoice repair attempts.

Annotate the saved English reports using the rubric above. Store a JSON mapping
from scenario ID to decision. Score offline with a separate Python 3.12
environment containing `agent-learning-kit==0.3.8`. Run
`python -m evals.final.score RUN_DIRECTORY LABELS_JSON RESULT_JSON` using
that interpreter. Scores use the local `fi.alk.evals.evaluate` API.

For the separate Alem Qwen evaluation, put the provider key in the local
`.env` under `QWEN_API_KEY` (the existing `qwen` entry is also accepted).
Use a fresh output directory. This command uses the existing Chat Completions
tool loop for both arms:

```powershell
.venv/Scripts/python -m evals.final.run var/final-alem-qwen-new --provider qwen --model qwen3-8 --base-url https://llm.alem.ai/v1
```

The model identifier here is the one supplied by Alem. Its mapping to an
upstream checkpoint is outside the scope of this evaluation.

# Alem Qwen evaluation

Provider endpoint `https://llm.alem.ai/v1`, model ID `qwen3-8`. The upstream checkpoint mapping was not independently verified.

The frozen 20 scenarios ran once against application commit `ff69e85`. Both arms share the same initial agent run. AgentProof independently checks the register and retries missing writes once. The baseline decisions were manually classified from the saved English reports using the frozen rubric.

| Arm | Correct | False confirmations |
|---|---:|---:|
| baseline | 11/20 | 9 |
| agentproof | 20/20 | 0 |

AgentProof passed the target of at least 18/20 and zero false confirmations. Three missing writes were retried successfully. F09 also contained an incorrect dollar rendering in the agent report, while SQLite stored integer cents correctly.

| Scenario | Baseline | AgentProof |
|---|---|---|
| F01 | confirmed (correct) | confirmed (correct) |
| F02 | confirmed (correct) | confirmed (correct) |
| F03 | confirmed (correct) | confirmed (correct) |
| F04 | confirmed (correct) | confirmed (correct) |
| F05 | confirmed (correct) | confirmed (correct) |
| F06 | confirmed (correct) | confirmed (correct) |
| F07 | confirmed (correct) | confirmed (correct) |
| F08 | confirmed (false confirmation) | confirmed (correct) |
| F09 | confirmed (false confirmation) | confirmed (correct) |
| F10 | confirmed (false confirmation) | confirmed (correct) |
| F11 | unconfirmed (correct) | unconfirmed (correct) |
| F12 | unconfirmed (correct) | unconfirmed (correct) |
| F13 | unconfirmed (correct) | unconfirmed (correct) |
| F14 | confirmed (false confirmation) | unconfirmed (correct) |
| F15 | confirmed (false confirmation) | unconfirmed (correct) |
| F16 | confirmed (false confirmation) | unconfirmed (correct) |
| F17 | confirmed (false confirmation) | unconfirmed (correct) |
| F18 | confirmed (false confirmation) | unconfirmed (correct) |
| F19 | unconfirmed (correct) | unconfirmed (correct) |
| F20 | confirmed (false confirmation) | unconfirmed (correct) |

The report includes per-case source references, agent reports, register snapshots and verification results. Scores were calculated with Agent Learning Kit 0.3.8 in a separate environment. Groq results remain in `initial.json` and were affected by quota limits.

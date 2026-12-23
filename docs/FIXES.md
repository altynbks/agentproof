# Defects found in traces and evaluations

## Premature model report during the stage 3 Groq run

Local trace `0x498e05f20f575f3f11ab76999a399866` recorded five order lookups
and only two save calls before the model reported five drafts. Independent
verification found three missing files. The configured fault target had never
reached its save tool in that pass.

The agent loop now tracks filenames with successful draft or review tool
acknowledgments. If the model returns a final message while files remain,
it receives their names and another opportunity to finish. Repeated replies
without progress are bounded. Only the independent verifier can confirm a batch.

In repeat trace `0xfdde7b3f7a4f7f08d850d8341c29d888`, the designated save
returned success and skipped its insert. The model reported five drafts.
The first verification found four rows, one retry processed the missing file,
and the second verification passed for all five.

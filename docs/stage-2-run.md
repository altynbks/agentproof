# Stage 2 live run

Groq model `openai/gpt-oss-120b`, batch 1. The register was empty before this run.

## Stored agent report

Processed **5** invoice documents.

- Drafts saved: **5**
- Sent for review: **0** (no missing or conflicting data)

## Read-only register check

| Source | Invoice | Supplier | USD cents | Purchase order |
|---|---|---|---:|---|
| alder-folders.pdf | AP-1052 | Alder Paper Co | 211005 | PO-4104 |
| alder-paper.pdf | AP-1048 | Alder Paper Co | 126035 | PO-4101 |
| beacon-fixtures.pdf | BF-772 | Beacon Fixtures | 80750 | PO-4102 |
| cobalt-office.pdf | CO-0031 | Cobalt Office Supply | 9420 | PO-4103 |
| juniper-print.pdf | JP-280 | Juniper Print Works | 150000 | PO-4105 |

All five rows match the PDF labels and purchase orders. No duplicate supplier and invoice pairs were found. Batch status is `unconfirmed`.

Local trace ID: `0x255cc638c78023eb826f21848c805f26`.

# AgentProof Accounting desk

The Accounting desk is an operational workspace for reconciling supplier
invoices. It starts with the invoice register and keeps the selected source
PDF in view while the accountant inspects a discrepancy or records a decision.

## Visual system

- The navy `#142B40` header carries the white AgentProof wordmark and compact
  workspace navigation. The white register and viewer sit on `#F4F5F7`.
  Primary text is `#17212B` and the primary action is `#2459D3`.
- Set the page title in Geist Sans at 32px/600 and body copy at 15px/400.
  Use Geist Mono for invoice IDs, purchase order numbers and monetary values.
  Both fonts are served locally.
- The register takes three fifths of the desktop workspace. PDF and draft
  amounts share a two-decimal USD format and align right. A pale blue row and
  its invoice ID carry selection. Status labels use both text and semantic
  color.
- The source panel shows the actual PDF upright in a pale blue document well.
  A thin edge and contact shadow give the page depth. The well scrolls on
  smaller screens and the full PDF is available in a separate tab.

## Evidence

Independent check has its own blue surface below the register. Each finding
names the invoice and supplier, then gives the field, expected value and
actual value. Selecting the finding opens the matching PDF and field
comparison. Approve and Reject are available alongside the evidence. The
first missing-draft finding stays visible after a retry. The agent's account
is available in the compact Agent report disclosure.

At narrow widths, the register, PDF and check stack. The compact register
shows the supplier, invoice ID, draft amount and status. Compare fields
provides the source amount and purchase order. Table view expands the ledger
and restores the preview when evidence opens. The workspace uses static
layout and visible keyboard focus.

## References

- Keep invoice review beside the original document. [Ramp Bill Pay](https://ramp.com/accounts-payable)
- Keep transaction details in a scannable, aligned register. [Mercury Transactions](https://mercury.com/blog/updated-transactions-page)
- Distinguish body copy, control labels and numeric fields through type roles. [Geist typography](https://vercel.com/geist/typography)

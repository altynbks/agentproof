# AgentProof accounting desk

## Art direction

- **Product.** An accountant reconciles supplier invoices against drafts and purchase orders, then resolves exceptions with the source at hand.
- **Character.** Precise, quiet, and accountable.
- **World.** A white register on a cool gray work surface, with a slate document well on the right.
- **Focus.** Give the register the larger share of the layout. The PDF is the one material detail, a stack of real invoice pages on a thin matte backing.
- **Signature.** The selected invoice number links the register, the source preview and the evidence from the independent check.

Use a queue beside its source and actions, as in [Ramp accounts payable](https://ramp.com/accounts-payable). Use stable columns and aligned amounts, as in [Mercury Transactions](https://mercury.com/blog/updated-transactions-page). Keep navigation shallow and aligned, drawing on [Linear](https://linear.app/now/how-we-redesigned-the-linear-ui). Use the [Geist type system](https://vercel.com/geist/typography) for explicit roles and consistent metrics.

## Visual system

Use Geist Sans at 32px/500 for the page, 20px/600 for sections, 15px/400 for body and invoice amounts, and 13px/400 for secondary labels. Supplier names use 15px/600. Use Geist Mono for invoice and PO identifiers and right-aligned tabular Geist Sans for money. Both typefaces are served locally.

Cool gray `#F2F3F5` frames white `#FFFFFF` surfaces with text `#17212B`, secondary text `#526170` and rules `#DCE1E6`. Use blue `#2459D3` for the primary action and focus, green `#246344` for verification and red `#A52D29` for discrepancies. Selection uses a full-width pale blue tint. Fine row rules guide scanning and a neutral surface anchors the independent result.

## Register and evidence

The register comes first. Selecting an invoice by mouse or keyboard updates the adjacent PDF and identifies the selected row. Arrow keys move between invoices. Table view gives the register the full width and keeps the flat PDF available when comparing fields. On narrow screens the register, source preview and check stack in reading order.

Independent check follows the register and shows the actual verification state. A discrepancy names the invoice and presents expected and actual values. The document and comparisons are available in the same workspace, with Approve and Reject after the evidence. A recovered write leaves the first finding visible. The agent's report is available in a disclosure below the independent check.

## Source PDF

PDF.js draws the selected page onto the upper sheet. A fixed near-overhead view gives the PDF most of the slate well and exposes the offset edges of the thin stack. Soft directional light defines the sheets, and a close contact shadow anchors them to the surface. The scene renders on mount, resize and document changes. The flat PDF is available through an adjacent link and is used as the embedded preview when WebGL is unavailable.

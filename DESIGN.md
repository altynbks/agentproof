# AgentProof Accounting desk

The Accounting desk is an operational workspace for reviewing supplier invoices. The queue, field comparison and source PDF stay visible together on desktop.

## Layout

- The batch summary separates the batch status from invoice counts. Show an amount difference only when both values exist.
- The independently scrolling queue places cases needing review first. Selecting a case updates the comparison and PDF.
- The comparison uses Field, PDF, Register and PO columns. Only amounts that differ from the PDF receive error emphasis.
- A correctable draft offers a confirmation with the old and new values. Manual review leaves the batch unconfirmed. Action history and the agent report are collapsed by default.
- Demo fault settings live in a labeled disclosure. Table view remains available. Narrow screens stack the regions.

## Visual system

- Navy `#142B40` header, white surfaces, `#F4F5F7` background, `#17212B` text and `#2459D3` primary actions.
- Locally served Geist Sans at 32px/600 for the title, 18px/600 for section headings and 15px for body text. Geist Mono and tabular numerals for identifiers and right-aligned amounts.
- Use 8, 12, 16 and 24px spacing, thin `#D9E0E8` borders and 6–8px corners.
- Verified uses green `#176344`, Needs review uses amber `#805009`, and blocked or missing states use red `#A0292E`. In review uses blue. Unconfirmed describes the batch.
- Preserve visible keyboard focus and reduced-motion support. Avoid decorative effects and nested cards.

## Reference patterns

- [Ramp](https://support.ramp.com/purchases-orders-in-ramp/) for the purchase-order matching workflow.
- [Stripe](https://docs.stripe.com/dashboard/search) for scannable columns.
- [Linear](https://linear.app/docs/display-options) for compact lists and status properties.

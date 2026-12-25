# AgentProof Accounting desk

The Accounting desk keeps the invoice queue, selected comparison and source PDF visible together.

## Layout

- Desktop uses a shared 12px rounded frame with 300px, flexible and 440px columns. The frame fills the space below the header and title row. Each region can scroll independently.
- Use 32px page margins and 20–24px column padding. Buttons are 44px high with 8px corners.
- Show batch status beside the page title. The queue places exceptions first and displays each invoice's amount and status.
- The selected case shows the supplier, invoice number and PO from the source. Show the amount difference and correction action only when applicable.
- Compare PDF, Register and PO. Hide the supplier row only when all three values match. Highlight a reliably located PDF total when the register amount differs.
- Keep action history, first check, agent report and demo settings collapsed. Preserve table view and stack regions on smaller screens.

## Visual system

- IBM Plex Sans 400, 600 and 700, served locally. Use tabular numerals throughout.
- Page title 24px, supplier 20px, section headings 16px, body 14px and labels at least 13px. Difference amounts use 28px.
- Retain the project navy, neutral surfaces, blue primary actions, green verified states, amber review states and red discrepancies.
- Maintain visible keyboard focus and reduced-motion support.

# AgentProof accounting desk

## Art direction

A financial control workspace on warm gray (`#F2F1ED`) with blue-black type (`#182B38`) and fine rules. The application bar carries the product name and the two main actions, with blue (`#2459D3`) for the primary action. The source documents sit against a navy stage (`#172C3D`) in the left third, alongside a light invoice register in the right two thirds.

Take the close tolerances, matte finishes, discernible bevels and directional product lighting from [teenage engineering TX-6](https://teenage.engineering/products/tx-6). Design the holder around the thickness and dimensions of a sheet of paper. Use the dark studio surface to bring out the white paper and pick up the thin dark contact shadow under the holder.

Take the consistent alignment, restrained application chrome and clear content hierarchy from [Linear's UI redesign](https://linear.app/now/how-we-redesigned-the-linear-ui). Keep the register, document selector, reports and review controls in the plane of the screen. Align currency figures on the right and use the same inset and baseline rhythm across rows, headings and summary.

## Materials and typography

The document holder is a narrow matte graphite plate with an exposed bevel and a folded aluminum spring clip. Five light paper leaves fan out from the clip so their individual cut edges are visible. PDF.js renders the selected invoice page onto the top sheet. A fixed orthographic camera and soft contact shadows show the thickness of the metal and paper. The workspace uses local IBM Plex Sans for interface text and IBM Plex Mono for identifiers and currency.

Green (`#246344`) marks verified outcomes. Red (`#A52D29`) flags mismatched evidence and missing register entries. Pending, reported and review states carry explicit text on neutral surfaces.

## Behavior

The Three.js scene renders on mount, resize and PDF selection. The underlying HTML canvas is the PDF preview when WebGL is unavailable. Table view gives the full work area to the flat register and keeps row-level evidence available. On narrow screens the register and source controls stack with no horizontal document overflow.

SSE updates register data and statuses as events arrive. Save acknowledgments describe what the agent reported, and an independent register read supplies the verification state. The independent check shows the invoice ID, supplier and expected and actual values for unresolved discrepancies. The initial missing write remains visible after a retry. Source PDF, register and purchase-order values can be compared in the evidence panel.

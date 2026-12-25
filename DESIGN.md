# AgentProof accounting desk

## First frame

The work surface is the interface. A compact application bar holds the product name, Table view and Run demo batch. Below it, the accounting desk fills the viewport. The headline names the task in plain language. The desk reads from left to right: incoming invoices, the open register and the review tray.

The incoming tray holds the actual first-page PDF above slightly misaligned sheets. The register is the largest object. Its left page pairs the agent report with the independent verification status. Its right page lists the source invoices and gives each draft a place to appear. The separate review tray starts empty. A warm limestone surface, deep blue-grey lacquered trays, ivory uncoated paper and navy ink form the palette. Green is reserved for verified results and red for discrepancies.

## Reference study

- Visible cut edges, folds and crisp type make the paper feel tangible in [Pop-up Card](https://pop-up-card.llama3d.studio/). AgentProof uses its own PDF pages and gives each sheet a visible edge.
- Directional window light and surfaces that meet in shadow make the workspace feel grounded in [Graffico Office](https://office.graffico.it/). AgentProof uses a soft diagonal key light and contact shadows under its trays and register.
- The restrained opening composition of [My Little Storybook](https://exp-my-little-storybook.lusion.co/) establishes where to look before advancing the narrative. AgentProof leads from the incoming tray to the register and keeps the review tray visually quiet until an invoice needs attention.

## Spatial and flat views

An orthographic camera sits 32° from the vertical. WebGL renders the desk, trays, sheet edges and book binding. CSS3D uses the same camera and world units for the live PDF, register and labels. Interactive surfaces sit inside their geometry with clearance from the visible tray rims. Native controls retain their tab order. Narrow layouts, unsupported WebGL and Table view use the flat HTML workspace. Evidence opens in a flat comparison panel with the Source PDF, Register and Purchase order.

Local IBM Plex Sans carries labels and controls. IBM Plex Mono carries invoice identifiers, amounts and compact document headings. Local Lucide icons mark actions. All scene geometry and textures are procedural.

## Event sequence for the next stage

An acknowledged draft write lifts and turns its source sheet on the way to the register. Verification reveals the actual checks in order. A missing write brings the camera closer to its row and holds briefly on the red discrepancy mark. The retry event brings the sheet back. Verification alone can produce a green Verified result. A case requiring a decision moves to the review tray. Reduced motion updates positions and outcomes immediately. GSAP drives motion and Flip handles the transition to Table view. Rough Notation is confined to flat evidence.

The first approval frame shows the genuine ready state with the actual demo PDF and empty draft slots.

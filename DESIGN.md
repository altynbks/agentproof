---
name: AgentProof
description: A light accounting desk for reviewing invoices and register evidence.
colors:
  paper: "#f4f1e9"
  surface: "#fffdf7"
  ink: "#202e38"
  muted: "#52636d"
  line: "#cbd1ca"
  verified: "#246344"
  discrepancy: "#a52d29"
typography:
  sans: "IBM Plex Sans"
  mono: "IBM Plex Mono"
---

# Design

## Overview

The accounting desk uses warm paper, blue-black ink and fine ledger rules.
Source documents sit on the left and corresponding register entries on the
right. The empty slot gives the discrepancy a clear place in the composition.

## Layout

Use a wide two-column desk with a compact navigation bar. Keep document order
consistent across the stack and register. Collapse to a vertical layout on
narrow screens. Place field comparisons immediately below the desk.

## Typography

Use IBM Plex Sans for interface text and IBM Plex Mono for invoice identifiers
and amounts. Enable tabular numerals. Use a large, medium-weight heading and
clear column labels that remain legible at 1080p.

## Elevation and Depth

Paper edges use subtle offset shadows. Ledger panels stay flat with fine
horizontal rules. Reserve depth for source documents.

## Shapes

Use restrained corners and square document edges. Status labels use compact
rounded outlines.

## Motion

Future motion follows real backend events. Move documents between corresponding
slots, pause on missing entries, and stamp Verified only after verification.
Honor prefers-reduced-motion with immediate state changes.

## Do's and Don'ts

**The Evidence Rule.** Show the source and register values for discrepancies.

**The Color Rule.** Green denotes verified values. Red denotes discrepancies.
Keep other controls neutral. Avoid gradients, glass effects, glows, particles,
spring motion and decorative metrics.

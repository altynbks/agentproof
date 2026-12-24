# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

An accountant processes batches of supplier invoices and resolves exceptions.
A hackathon judge watches a two to three minute demonstration.

## Product Purpose

Confirm invoice processing using independent evidence from source PDFs,
purchase orders and the register.

## Positioning

AgentProof checks actual register entries and retries a missing write once,
even when the agent reports success.

## Operating Context

The accountant works with text PDFs and a SQLite register. The demo makes the
first verification failure and subsequent recovery visible.

## Capabilities and Constraints

Use FastAPI templates and local ES modules. Preserve agent and verification
logic. Human review supports Approve and Reject. Use synthetic demo invoices.

## Product Principles

- Show source evidence alongside register values.
- Confirm only after independent verification.
- Keep exceptions visible and actionable.
- Support reduced motion and a table view.

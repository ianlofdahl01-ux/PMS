# Pharmacy Platform

A venture-scale pharmacy platform for patients, pharmacists, and operations teams.

## What We're Building

This product starts as a focused digital pharmacy platform:

- Patient onboarding and account management
- Prescription intake and tracking
- Inventory visibility
- Claims and billing workflow
- Compliance and audit logging
- Shipment updates and notifications

The long-term goal is not "generic pharmacy software." The wedge is a highly operational, compliance-first pharmacy experience that is easier for patients and more efficient for pharmacy operators.

## The Best First Market

To build toward a large outcome, we should start narrow:

- Independent and regional pharmacies
- Cash-pay and simple refill workflows first
- A small number of payer and shipping integrations
- One state or one operating region before expanding

That gives us a real go-to-market wedge instead of trying to solve all of healthcare on day one.

## Repo Structure

- `docs/` product, venture, and delivery plans
- `infra/` local infrastructure and deployment foundations
- `apps/` patient-facing experiences
- `services/` backend services
- `packages/` shared contracts and config

## Current Build Status

The repo now includes an MVP scaffold for:

- `apps/web`
- `services/api-gateway`
- `services/patient-service`
- `services/prescription-service`
- shared contracts in `packages/shared-contracts`

The current internal auth flow is also working locally end to end:

- admin-managed user invites
- password reset generation and completion
- notification delivery through the local test email provider
- webhook-driven notification state updates back into the admin UI
- friendly handling for reused or expired one-time invite and reset links
- the same invite/reset/notification flow verified on PostgreSQL-backed persistence
- configurable operational analytics thresholds and workflow policy
- exception-family-specific SLA, stale-escalation, and patient-response policy controls

Use [docs/build-next.md](C:/Users/ianlo/OneDrive/Documents/New%20project/docs/build-next.md) for the recommended implementation order from here.

## Verification

For the current admin feedback and control-tower coverage, run:

- `npm run verify:admin`
- `npm run verify:admin-live`

`verify:admin` covers the deterministic checks: web typecheck, web tests, and gateway workflow tests.

`verify:admin-live` adds the live admin smoke suite on top when the local web and gateway services are already running and healthy.

## Local Infrastructure

`infra/docker-compose.yml` provides a local starting stack for:

- PostgreSQL
- Redis
- RabbitMQ
- MinIO as an S3-compatible local document store

This is enough to begin building the first backend slice without overcommitting to full production complexity.

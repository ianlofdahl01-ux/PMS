# MVP Scope

## Product Thesis

The company becomes valuable by owning a painful workflow with strong retention, regulatory defensibility, and embedded operations. In pharmacy, that means reducing friction across prescription processing, fulfillment, claims, and patient communication.

## Wedge

Start with a B2B2C pharmacy operations platform for independent or regional pharmacies.

Why this wedge:

- clear operational pain
- fragmented tooling
- recurring prescription volume
- measurable ROI
- realistic path to expansion into broader care coordination and pharmacy infrastructure

## MVP Outcome

The MVP should prove that a pharmacy can process real prescriptions faster and with fewer manual handoffs using our software.

## Must-Have MVP Features

### Patient App / Web

- account creation and login
- profile and insurance capture
- prescription upload
- refill request
- order status tracking
- notification preferences

### Pharmacy Operations

- patient lookup
- prescription intake queue
- prescription status workflow
- pharmacist notes
- inventory availability checks
- shipment status updates

### Platform

- API gateway
- authentication and role-based access
- audit logging
- notifications
- document storage

## Delay Until Later

- multi-warehouse optimization
- advanced clinical decision support
- broad insurer network support
- deep analytics warehouse work
- full mobile apps before workflow fit is proven
- marketplace or provider referral features

## MVP Services

Keep the first version smaller than the full target architecture.

Build first:

- `api-gateway`
- `patient-service`
- `prescription-service`
- `notification-service`
- `compliance-audit-service`

Stub or simplify initially:

- `inventory-service`
- `billing-claims-service`
- `shipping-service`

## 90-Day Delivery Plan

### Phase 1: Foundation

- define ICP and user journeys
- stand up local infrastructure
- create auth, user model, and audit logging
- create service contracts for patient and prescription domains

### Phase 2: Core Workflow

- patient onboarding
- prescription upload and parsing pipeline
- pharmacist review queue
- manual status transitions
- notifications for key events

### Phase 3: Pilot Readiness

- reporting for operational metrics
- basic inventory validation
- shipment tracking integration
- permission hardening
- audit and compliance review

## Success Metrics

The MVP is working if we can show:

- time from intake to pharmacist review decreases
- refill completion rate improves
- patient support contacts drop
- pharmacies retain usage weekly
- at least one pilot customer is willing to pay

## Regulatory Note

This product touches PHI and regulated workflows. From the start we should design for:

- encryption in transit and at rest
- full auditability
- role-based access control
- minimum necessary access
- secure document handling

This is not legal advice, but it should shape architecture from day one.

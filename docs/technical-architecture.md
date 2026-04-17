# Technical Architecture

## Stack Assumption

This scaffold uses a TypeScript monorepo because it is fast for an early team to hire around, easy to share contracts across services, and practical for shipping an MVP.

## Initial Topology

- `apps/web`: patient-facing web application
- `services/api-gateway`: public API entry point
- `services/patient-service`: patient profiles and identity-domain workflows
- `services/prescription-service`: prescription intake and status workflows
- `packages/shared-contracts`: shared domain types and event schemas
- `packages/config`: shared environment loading and app config helpers

## Architectural Principle

Even though the target vision is microservices, the first build should behave like a modular monorepo with clear domain boundaries. That keeps us fast without losing the ability to split services more cleanly later.

## First Build Slice

Ship this path first:

1. patient creates account
2. patient uploads prescription metadata
3. prescription enters pharmacist review queue
4. status changes trigger notifications

## What We Are Intentionally Not Solving Yet

- native mobile apps
- broad insurer integrations
- advanced inventory forecasting
- warehouse analytics pipelines
- full event choreography across every domain

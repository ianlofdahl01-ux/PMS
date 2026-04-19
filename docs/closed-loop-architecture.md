# Closed-Loop Prescription Architecture

## Goal

Extend the current patient intake and pharmacy workflow so a prescription can begin with a provider, move through pharmacy operations, and stay visible to the patient without splitting into separate tracking systems.

## Architecture Shape

The next slice should keep one prescription aggregate and one event timeline.

- patient intake and provider intake both create the same patient plus prescription records
- the prescription stores source metadata so the team can tell who initiated the request and where it came from
- provider-originated requests emit a dedicated `prescription.provider_received` event before normal pharmacy work begins
- notifications fan out by audience from the same event stream instead of creating a second provider-only workflow

## Source Metadata Contract

Store source metadata directly on `PrescriptionRecord.sourceMetadata`.

- `originatorRole`: `patient`, `prescriber`, or `pharmacy`
- `sourceChannel`: `patient_portal`, `provider_portal`, `ehr`, `fax`, `phone`, `api`, `paper`, or `other`
- `receivedAt`: canonical intake timestamp
- `sourceLabel`: human-readable origin such as `Dr. Singh portal` or `Main clinic fax queue`
- `externalReferenceId`: upstream fax, portal, or EHR reference for reconciliation
- `receivedBy`: internal actor or system that accepted the request
- `prescriber`: optional prescriber identity block with name, practice, NPI, and contact paths

This keeps provider context attached to the prescription itself, which means queue views, audits, notifications, and patient status can all read the same source of truth.

## Event Model

Use the existing event spine with one new intake-stage event.

- `prescription.created`: prescription row exists
- `prescription.provider_received`: provider-originated request entered the pharmacy lifecycle with provider identity and source context
- existing workflow and status events continue unchanged after intake

Recommended event behavior:

1. create patient
2. create prescription with `sourceMetadata`
3. publish `prescription.created`
4. if `sourceMetadata.originatorRole === "prescriber"`, publish `prescription.provider_received`
5. fan out notifications and status presentation from those events

## Audience Routing

Keep routing audience-specific, but event-native.

- patient receives the same lifecycle updates already supported today
- pharmacy users see provider context in queue cards, handoff notes, and audit history
- provider notifications subscribe to `prescription.provider_received`, prescriber resolution events, and later-ready milestones

Provider notifications should be additive, not parallel:

- confirmation that the pharmacy received the request
- clarification requests when workflow enters `provider_question`
- resolution updates when the pharmacy receives needed provider feedback
- optional final fulfillment summary once the medication is shipped or ready

## Thin-Slice Rollout

Build this in four steps so the product stays demoable after each change.

1. add contract support for `sourceMetadata` plus `prescription.provider_received`
2. add a provider-originated intake path that maps into the existing intake service and persists `sourceMetadata`
3. teach the notification service to target provider recipients for provider-specific events
4. expose provider/source context in pharmacist queue views and patient status timeline summaries where appropriate

## Guardrails

- do not fork prescription state by audience; all roles should read one lifecycle
- keep provider data optional so current patient intake still works unchanged
- treat external reference ids as reconciliation aids, not primary keys
- only surface provider details to the patient when the copy is intentionally patient-safe
- preserve existing patient notification preference behavior; provider routing should use provider contact data instead

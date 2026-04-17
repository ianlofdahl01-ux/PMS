# Build Next

## What Exists Now

- workspace root with shared TypeScript config
- patient web app scaffold
- API gateway with local HTTP intake endpoints
- patient service with file or PostgreSQL-backed persistence
- prescription service with file or PostgreSQL-backed persistence
- shared contracts for patient, prescription, intake, and pharmacist queue flows
- pharmacist dashboard for review queue and status updates
- user-backed authentication with role-aware signed sessions
- audit logging for pharmacist queue views and prescription status updates
- domain event persistence for prescription and authentication workflows
- notification generation from prescription lifecycle domain events
- admin-managed user lifecycle with role-based policy enforcement
- data-scoped pharmacist access using assigned patient lists or all-record scope
- workflow-scoped pharmacist permissions for queue, status, audit, event, notification, and admin actions
- notification fan-out adapters for in-app, email, and SMS delivery records
- invitation acceptance and password-reset flows for internal users
- local test email provider for invite and reset verification
- webhook-driven delivered status updates reflected in the admin UI
- friendly inline error handling for reused or expired invite and reset links
- PostgreSQL bootstrap schema in `db/init.sql`

## Recommended Next Implementation Order

1. run local infrastructure with `docker compose -f infra/docker-compose.yml up -d`
2. switch `.env` to `PERSISTENCE_MODE=postgres`
3. verify real email/SMS provider credentials and webhook delivery in a live environment
4. harden invitation delivery so links are sent through email instead of only shown in admin tooling
5. add audit coverage for invitation acceptance and password-reset completion

## First Thin Slice Definition

By the end of the next coding phase, a user should be able to:

1. open the web app
2. submit intake information
3. create a patient record
4. create a prescription record
5. view a returned status page

## Key Founder Reminder

The goal is not to build every service. The goal is to get one pharmacy workflow working end to end and use that to learn, sell, and iterate.

## Running The Upgraded Flow

1. start the API gateway
2. start the web app
3. start the test email provider with `npm run dev:test-email-provider`
4. set `.env` so `EMAIL_PROVIDER_MODE=generic`, `EMAIL_PROVIDER_URL=http://localhost:4100/messages`, and `NOTIFICATION_WEBHOOK_SECRET` matches `TEST_EMAIL_WEBHOOK_SECRET`
5. visit `/admin` with an admin account to invite a pharmacist user whose username is a real email-format inbox address
6. open `http://localhost:4100/inbox?address=<that email>` to inspect the captured invite email
7. refresh `/admin` and confirm the invite notification moves from `sent` to `delivered` after the webhook callback lands
8. open `/invite` from that link, set a password, and land in the pharmacist workflow
9. visit `/pharmacist`, sign in with the invited account, and confirm the queue only exposes data and actions inside the user's assigned scope and workflow permissions
10. use `/reset-password` or an admin-generated reset link to confirm internal users can recover access without shared bootstrap credentials
11. visit `/status` with a created prescription id to view patient status

## Verified Local Auth Notification Flow

The following local flow has been verified against the current repo state:

1. create a repo-root `.env` using the notification settings in `.env.example`
2. start `dev:gateway`, `dev:web`, and `dev:test-email-provider`
3. sign into `/pharmacist` with the seeded admin account
4. open `/admin` and invite a new email-format username
5. open `http://localhost:4100/inbox?address=<email>` and confirm the invite email appears
6. refresh `/admin` and confirm `invite delivery` reaches `delivered`
7. open the invite link, set a password, and confirm the `user.invitation_accepted` event appears
8. generate a password reset for that same user from `/admin`
9. reopen the inbox, use the newest reset link, and set a new password
10. refresh `/admin` and confirm `reset delivery` reaches `delivered`

## Verified PostgreSQL Auth Notification Flow

The same auth notification flow has also been verified with PostgreSQL persistence.

### Runtime Setup

1. start PostgreSQL with Docker:
   `docker compose -f infra/docker-compose.yml up -d postgres`
2. set `.env` to:

```env
PERSISTENCE_MODE=postgres
POSTGRES_URL=postgresql://pharmacy:pharmacy@localhost:5432/pharmacy
API_BASE_URL=http://localhost:4000
API_PORT=4000
WEB_BASE_URL=http://localhost:3000

PHARMACIST_USERNAME=pharmacist
PHARMACIST_PASSWORD=changeme
PHARMACIST_SESSION_SECRET=replace-with-a-long-random-secret

EMAIL_PROVIDER_MODE=generic
EMAIL_PROVIDER_URL=http://localhost:4100/messages
EMAIL_PROVIDER_FROM=no-reply@pharmacy.test

NOTIFICATION_WEBHOOK_SECRET=test-webhook-secret
TEST_EMAIL_PROVIDER_PORT=4100
TEST_EMAIL_WEBHOOK_URL=http://localhost:4000/notifications/webhooks/email
TEST_EMAIL_WEBHOOK_SECRET=test-webhook-secret
TEST_EMAIL_DELIVERY_DELAY_MS=750
```

3. restart `dev:gateway`, `dev:web`, and `dev:test-email-provider`
4. sign into `/pharmacist` with `pharmacist` / `changeme`
5. invite a new email-format username from `/admin`
6. confirm the invite email appears in the test inbox and `/admin` shows `invite delivery: delivered`
7. accept the invite and confirm the user becomes active
8. generate a password reset for that same user
9. complete the reset from the newest inbox message
10. confirm `/admin` shows `reset delivery: delivered`

### Verified PostgreSQL Persistence

The successful PostgreSQL verification showed:

- `users` persisted the seeded admin account plus the invited user
- `domain_events` persisted `user.invited`, `user.invitation_accepted`, `user.password_reset_requested`, and `user.password_reset_completed`
- `notifications` persisted both invite and reset rows with:
  `provider = generic-email`
  `status = delivered`
  `delivered_at` populated
  `last_webhook_at` populated for email rows
- the user row cleared `password_reset_token_hash` and `password_reset_expires_at` after reset completion

### Example Verification Query

This query pattern was used to confirm the PostgreSQL-backed auth flow:

```sql
SELECT username, status, password_configured_at
FROM users
ORDER BY created_at DESC;

SELECT event_type, aggregate_id, created_at
FROM domain_events
ORDER BY created_at DESC;

SELECT source_event_type, channel, recipient_address, status, provider, delivered_at, last_webhook_at
FROM notifications
ORDER BY created_at DESC;
```

## Verified Local Env Values

These values were used for the successful local invite and reset verification:

```env
PERSISTENCE_MODE=file
API_BASE_URL=http://localhost:4000
API_PORT=4000
WEB_BASE_URL=http://localhost:3000

PHARMACIST_USERNAME=pharmacist
PHARMACIST_PASSWORD=changeme
PHARMACIST_SESSION_SECRET=replace-with-a-long-random-secret

EMAIL_PROVIDER_MODE=generic
EMAIL_PROVIDER_URL=http://localhost:4100/messages
EMAIL_PROVIDER_FROM=no-reply@pharmacy.test

NOTIFICATION_WEBHOOK_SECRET=test-webhook-secret
TEST_EMAIL_PROVIDER_PORT=4100
TEST_EMAIL_WEBHOOK_URL=http://localhost:4000/notifications/webhooks/email
TEST_EMAIL_WEBHOOK_SECRET=test-webhook-secret
TEST_EMAIL_DELIVERY_DELAY_MS=750
```

## Local Test Email Provider

The monorepo includes a lightweight local email provider for end-to-end invite and reset testing.

- `POST /messages` accepts the existing generic provider payload from `notification-service`
- `GET /messages` returns all captured messages as JSON
- `GET /inbox?address=user@example.com` filters the inbox by recipient and renders a simple browser view

When the provider accepts an email, it stores the message locally and then posts a `delivered` webhook to the API gateway after a short delay so the admin notification timeline reflects the real webhook transition.

## Known Local Notes

- the test email provider must be restarted after `.env` changes so it picks up the webhook secret
- the web app may need a restart after server-action changes if hot reload does not pick them up cleanly
- reused or expired invite and reset links now return the user to the page with a friendly inline message instead of a generic internal server error
- the seeded default account is an admin in both file and PostgreSQL modes so `/admin` is reachable immediately after bootstrap
- the API gateway now applies the PostgreSQL schema during startup so fresh local databases get shipment columns before the first workflow write

## Verified Pharmacy Workflow Path

The current pharmacy slice has been verified on PostgreSQL persistence with the following browser flow:

1. submit a prescription from `/intake`
2. save the returned prescription id from `/status`
3. sign into `/pharmacist`
4. move the prescription through the core workflow states
5. add workflow notes during status changes
6. attach shipment carrier, tracking number, and estimated delivery date before or during shipment
7. confirm `/status` shows the updated milestone view, shipment details, and status history

### Pharmacy Persistence Checks

The verified workflow persisted:

- a final prescription row with shipment metadata
- audit entries for each `prescription.status_updated` action
- `prescription.created` and `prescription.status_changed` domain events
- delivered email notifications for each prescription status change

### Dashboard Workflow Notes

- the pharmacist dashboard supports filtering audit and event history by prescription id
- the pharmacist dashboard can filter down to note-bearing history only
- patient-facing status history now surfaces workflow notes entered during pharmacist updates

CREATE TABLE IF NOT EXISTS patients (
  id TEXT PRIMARY KEY,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT NOT NULL,
  date_of_birth DATE NOT NULL,
  insurance_payer_name TEXT NOT NULL DEFAULT '',
  insurance_member_id TEXT NOT NULL DEFAULT '',
  insurance_group_number TEXT,
  notification_email_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  notification_sms_enabled BOOLEAN NOT NULL DEFAULT TRUE
);

ALTER TABLE patients ADD COLUMN IF NOT EXISTS insurance_payer_name TEXT NOT NULL DEFAULT '';
ALTER TABLE patients ADD COLUMN IF NOT EXISTS insurance_member_id TEXT NOT NULL DEFAULT '';
ALTER TABLE patients ADD COLUMN IF NOT EXISTS insurance_group_number TEXT;
ALTER TABLE patients ADD COLUMN IF NOT EXISTS notification_email_enabled BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE patients ADD COLUMN IF NOT EXISTS notification_sms_enabled BOOLEAN NOT NULL DEFAULT TRUE;

CREATE TABLE IF NOT EXISTS prescriptions (
  id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  medication_name TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  status TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL,
  notes TEXT NOT NULL,
  assigned_pharmacist_username TEXT,
  shipment_carrier TEXT,
  tracking_number TEXT,
  estimated_delivery_date DATE,
  shipped_at TIMESTAMPTZ,
  shipment_progress TEXT,
  shipment_progress_updated_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  workflow_state TEXT NOT NULL DEFAULT 'pending',
  workflow_state_reason TEXT,
  workflow_state_note TEXT,
  patient_facing_ask TEXT,
  workflow_state_updated_at TIMESTAMPTZ,
  workflow_state_updated_by TEXT,
  snoozed_until TIMESTAMPTZ,
  insurance_issue_subtype TEXT,
  insurance_resolution TEXT,
  insurance_resolution_note TEXT,
  insurance_resolved_at TIMESTAMPTZ,
  insurance_resolved_by TEXT,
  prescriber_issue_subtype TEXT,
  prescriber_resolution TEXT,
  prescriber_resolution_note TEXT,
  prescriber_resolved_at TIMESTAMPTZ,
  prescriber_resolved_by TEXT,
  inventory_issue_subtype TEXT,
  inventory_resolution TEXT,
  inventory_resolution_note TEXT,
  inventory_resolved_at TIMESTAMPTZ,
  inventory_resolved_by TEXT,
  scheduling_fulfillment_issue_subtype TEXT,
  scheduling_fulfillment_resolution TEXT,
  scheduling_fulfillment_resolution_note TEXT,
  scheduling_fulfillment_resolved_at TIMESTAMPTZ,
  scheduling_fulfillment_resolved_by TEXT,
  shipment_issue_subtype TEXT,
  shipment_resolution TEXT,
  shipment_resolution_note TEXT,
  shipment_resolved_at TIMESTAMPTZ,
  shipment_resolved_by TEXT,
  outreach_resolution TEXT,
  outreach_resolution_note TEXT,
  outreach_resolved_at TIMESTAMPTZ,
  outreach_resolved_by TEXT,
  refill_request_status TEXT,
  refill_requested_at TIMESTAMPTZ,
  refill_requested_quantity INTEGER,
  refill_request_note TEXT,
  refill_reviewed_at TIMESTAMPTZ,
  refill_reviewed_by TEXT
);

ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS assigned_pharmacist_username TEXT;
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS shipment_carrier TEXT;
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS tracking_number TEXT;
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS estimated_delivery_date DATE;
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS shipped_at TIMESTAMPTZ;
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS shipment_progress TEXT;
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS shipment_progress_updated_at TIMESTAMPTZ;
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMPTZ;
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS workflow_state TEXT NOT NULL DEFAULT 'pending';
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS workflow_state_reason TEXT;
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS workflow_state_note TEXT;
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS patient_facing_ask TEXT;
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS workflow_state_updated_at TIMESTAMPTZ;
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS workflow_state_updated_by TEXT;
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS snoozed_until TIMESTAMPTZ;
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS insurance_issue_subtype TEXT;
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS insurance_resolution TEXT;
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS insurance_resolution_note TEXT;
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS insurance_resolved_at TIMESTAMPTZ;
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS insurance_resolved_by TEXT;
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS prescriber_issue_subtype TEXT;
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS prescriber_resolution TEXT;
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS prescriber_resolution_note TEXT;
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS prescriber_resolved_at TIMESTAMPTZ;
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS prescriber_resolved_by TEXT;
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS inventory_issue_subtype TEXT;
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS inventory_resolution TEXT;
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS inventory_resolution_note TEXT;
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS inventory_resolved_at TIMESTAMPTZ;
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS inventory_resolved_by TEXT;
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS scheduling_fulfillment_issue_subtype TEXT;
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS scheduling_fulfillment_resolution TEXT;
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS scheduling_fulfillment_resolution_note TEXT;
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS scheduling_fulfillment_resolved_at TIMESTAMPTZ;
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS scheduling_fulfillment_resolved_by TEXT;
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS shipment_issue_subtype TEXT;
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS shipment_resolution TEXT;
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS shipment_resolution_note TEXT;
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS shipment_resolved_at TIMESTAMPTZ;
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS shipment_resolved_by TEXT;
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS outreach_resolution TEXT;
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS outreach_resolution_note TEXT;
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS outreach_resolved_at TIMESTAMPTZ;
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS outreach_resolved_by TEXT;
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS refill_request_status TEXT;
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS refill_requested_at TIMESTAMPTZ;
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS refill_requested_quantity INTEGER;
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS refill_request_note TEXT;
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS refill_reviewed_at TIMESTAMPTZ;
ALTER TABLE prescriptions ADD COLUMN IF NOT EXISTS refill_reviewed_by TEXT;

CREATE INDEX IF NOT EXISTS prescriptions_patient_id_idx ON prescriptions(patient_id);
CREATE INDEX IF NOT EXISTS prescriptions_status_idx ON prescriptions(status);
CREATE INDEX IF NOT EXISTS prescriptions_assigned_pharmacist_idx ON prescriptions(assigned_pharmacist_username, created_at DESC);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  status TEXT NOT NULL,
  access_scope TEXT NOT NULL,
  assigned_patient_ids JSONB NOT NULL,
  workflow_permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
  invitation_token_hash TEXT,
  invitation_expires_at TIMESTAMPTZ,
  invitation_token_preview TEXT,
  invited_at TIMESTAMPTZ,
  password_reset_token_hash TEXT,
  password_reset_expires_at TIMESTAMPTZ,
  password_reset_token_preview TEXT,
  password_configured_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL
);

ALTER TABLE users ADD COLUMN IF NOT EXISTS workflow_permissions JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS invitation_token_hash TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS invitation_expires_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS invitation_token_preview TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS invited_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_reset_token_hash TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_reset_expires_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_reset_token_preview TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_configured_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS users_role_idx ON users(role);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_id TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  details JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS audit_logs_target_idx ON audit_logs(target_type, target_id);
CREATE INDEX IF NOT EXISTS audit_logs_created_at_idx ON audit_logs(created_at DESC);

CREATE TABLE IF NOT EXISTS domain_events (
  id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  aggregate_type TEXT NOT NULL,
  aggregate_id TEXT NOT NULL,
  payload JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS domain_events_aggregate_idx ON domain_events(aggregate_type, aggregate_id);
CREATE INDEX IF NOT EXISTS domain_events_created_at_idx ON domain_events(created_at DESC);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL UNIQUE,
  source_event_type TEXT NOT NULL DEFAULT 'unknown',
  related_prescription_id TEXT,
  channel TEXT NOT NULL,
  recipient_id TEXT NOT NULL,
  recipient_address TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL,
  provider TEXT NOT NULL,
  attempt_count INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  provider_message_id TEXT,
  last_error TEXT,
  last_attempt_at TIMESTAMPTZ,
  next_retry_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  last_webhook_at TIMESTAMPTZ,
  read_at TIMESTAMPTZ,
  dismissed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE notifications ADD COLUMN IF NOT EXISTS attempt_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS max_attempts INTEGER NOT NULL DEFAULT 3;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS source_event_type TEXT NOT NULL DEFAULT 'unknown';
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS related_prescription_id TEXT;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS provider_message_id TEXT;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS last_error TEXT;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS last_attempt_at TIMESTAMPTZ;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS next_retry_at TIMESTAMPTZ;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMPTZ;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS last_webhook_at TIMESTAMPTZ;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS read_at TIMESTAMPTZ;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS dismissed_at TIMESTAMPTZ;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE INDEX IF NOT EXISTS notifications_recipient_idx ON notifications(recipient_id, created_at DESC);
CREATE INDEX IF NOT EXISTS notifications_related_prescription_idx ON notifications(related_prescription_id, created_at DESC);
CREATE INDEX IF NOT EXISTS notifications_provider_message_idx ON notifications(provider_message_id);
CREATE INDEX IF NOT EXISTS notifications_retry_idx ON notifications(status, next_retry_at);

CREATE TABLE IF NOT EXISTS operational_settings (
  id TEXT PRIMARY KEY,
  analytics_alert_thresholds JSONB NOT NULL,
  workflow_policy JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by TEXT,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL
);

ALTER TABLE operational_settings ADD COLUMN IF NOT EXISTS analytics_alert_thresholds JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE operational_settings ADD COLUMN IF NOT EXISTS workflow_policy JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE operational_settings ADD COLUMN IF NOT EXISTS updated_by TEXT;
ALTER TABLE operational_settings ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE operational_settings ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

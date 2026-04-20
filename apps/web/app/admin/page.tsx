import { cookies } from "next/headers";
import { appConfig } from "../../../../packages/config/src";
import { pharmacistCookieName, verifySessionToken } from "../../../../packages/config/src/auth";
import type {
  AuditLogEntry,
  InsuranceIssueSubtype,
  InsuranceResolution,
  InventoryIssueSubtype,
  InventoryResolution,
  NotificationRecord,
  OperationalExceptionFamily,
  OutreachResolution,
  PayerOutreachChannel,
  PrescriberIssueSubtype,
  PrescriberOutreachChannel,
  PrescriberResolution,
  CarrierOutreachChannel,
  ShipmentIssueSubtype,
  ShipmentResolution,
  SchedulingFulfillmentIssueSubtype,
  SchedulingFulfillmentResolution,
  SchedulingOutreachChannel,
  SupplierOutreachChannel,
  OperationalAnalytics,
  OperationalSettingsView,
  PharmacistQueueItem,
  PrescriptionWorkflowReason,
  PrescriptionWorkflowState,
  UserProfile,
  WorkflowPermission
} from "../../../../packages/shared-contracts/src";
import {
  createAdminManagedUser,
  generateUserPasswordReset,
  logControlTowerCarrierOutreachAttempt,
  logControlTowerPayerOutreachAttempt,
  logControlTowerPrescriberOutreachAttempt,
  logControlTowerSchedulingOutreachAttempt,
  logControlTowerSupplierOutreachAttempt,
  logControlTowerOutreachAttempt,
  regenerateUserInvitation,
  reassignControlTowerPrescription,
  reviewControlTowerProviderReply,
  resolveControlTowerInsurance,
  resolveControlTowerInventory,
  resolveControlTowerPrescriber,
  resolveControlTowerShipment,
  resolveControlTowerScheduling,
  resolveControlTowerOutreach,
  resetAllOperationalWorkflowFamilyPolicySettings,
  revokeUserInvitation,
  revokeUserPasswordReset,
  retryNotificationDelivery,
  runEscalationSweep,
  resetOperationalWorkflowFamilyPolicySettings,
  setControlTowerWorkflow,
  setManagedUserAccess,
  setManagedUserStatus,
  updateOperationalThresholdSettings,
  updateOperationalWorkflowPolicySettings
} from "./actions";
import {
  formatAdminAuthHistoryAction,
  getLatestAdminAuthHistoryEntry,
  selectRecentAdminAuthHistory
} from "./auth-history.mjs";
import { formatAdminErrorMessage, formatAdminSuccessMessage } from "./feedback.mjs";
import { selectAdminOperationsQueueSource } from "./queue-filter.mjs";

type PrescriptionSourceMetadata = NonNullable<PharmacistQueueItem["prescription"]["sourceMetadata"]>;

async function getToken() {
  return (await cookies()).get(pharmacistCookieName)?.value;
}

async function loadUsers(): Promise<UserProfile[]> {
  const token = await getToken();

  if (!token) {
    return [];
  }

  const response = await fetch(`${appConfig.apiBaseUrl}/users`, {
    headers: {
      Authorization: `Bearer ${token}`
    },
    cache: "no-store"
  });

  if (!response.ok) {
    return [];
  }

  return (await response.json()) as UserProfile[];
}

async function loadAuditLog(): Promise<AuditLogEntry[]> {
  const token = await getToken();

  if (!token) {
    return [];
  }

  const response = await fetch(`${appConfig.apiBaseUrl}/audit-log`, {
    headers: {
      Authorization: `Bearer ${token}`
    },
    cache: "no-store"
  });

  if (!response.ok) {
    return [];
  }

  return (await response.json()) as AuditLogEntry[];
}

async function loadNotifications(): Promise<NotificationRecord[]> {
  const token = await getToken();

  if (!token) {
    return [];
  }

  const response = await fetch(`${appConfig.apiBaseUrl}/notifications`, {
    headers: {
      Authorization: `Bearer ${token}`
    },
    cache: "no-store"
  });

  if (!response.ok) {
    return [];
  }

  return (await response.json()) as NotificationRecord[];
}

async function loadQueue(): Promise<PharmacistQueueItem[]> {
  const token = await getToken();

  if (!token) {
    return [];
  }

  const response = await fetch(`${appConfig.apiBaseUrl}/pharmacist/queue`, {
    headers: {
      Authorization: `Bearer ${token}`
    },
    cache: "no-store"
  });

  if (!response.ok) {
    return [];
  }

  return (await response.json()) as PharmacistQueueItem[];
}

async function loadOperationalAnalytics(): Promise<OperationalAnalytics | null> {
  const token = await getToken();

  if (!token) {
    return null;
  }

  const response = await fetch(`${appConfig.apiBaseUrl}/operations/analytics`, {
    headers: {
      Authorization: `Bearer ${token}`
    },
    cache: "no-store"
  });

  if (!response.ok) {
    return null;
  }

  return (await response.json()) as OperationalAnalytics;
}

async function loadOperationalSettings(): Promise<OperationalSettingsView | null> {
  const token = await getToken();

  if (!token) {
    return null;
  }

  const response = await fetch(`${appConfig.apiBaseUrl}/operations/settings`, {
    headers: {
      Authorization: `Bearer ${token}`
    },
    cache: "no-store"
  });

  if (!response.ok) {
    return null;
  }

  return (await response.json()) as OperationalSettingsView;
}

const workflowPermissions: WorkflowPermission[] = [
  "queue:view",
  "prescription:status:update",
  "audit:view",
  "events:view",
  "notifications:view",
  "users:manage"
];

const workflowReasonOptions: Array<{ value: PrescriptionWorkflowReason; label: string }> = [
  { value: "clinical_review", label: "Clinical review" },
  { value: "insurance_issue", label: "Insurance issue" },
  { value: "inventory_shortage", label: "Inventory shortage" },
  { value: "fulfillment_delay", label: "Scheduling or fulfillment delay" },
  { value: "shipment_exception", label: "Shipment exception" },
  { value: "provider_question", label: "Provider question" },
  { value: "patient_response", label: "Patient response" },
  { value: "payment_outreach", label: "Payment outreach" },
  { value: "other", label: "Other" }
];
const insuranceIssueSubtypeOptions: Array<{ value: InsuranceIssueSubtype; label: string }> = [
  { value: "prior_authorization", label: "Prior authorization" },
  { value: "coverage_denied", label: "Coverage denied" },
  { value: "formulary_exception", label: "Formulary exception" },
  { value: "step_therapy", label: "Step therapy" },
  { value: "plan_limit", label: "Plan limit" },
  { value: "coordination_of_benefits", label: "Coordination of benefits" },
  { value: "member_info_mismatch", label: "Member info mismatch" },
  { value: "other", label: "Other" }
];
const payerOutreachChannelOptions: readonly PayerOutreachChannel[] = ["phone", "fax", "portal", "email", "other"];
const insuranceResolutionOptions: Array<{ value: InsuranceResolution; label: string }> = [
  { value: "approved_by_payer", label: "Approved by payer" },
  { value: "authorization_approved", label: "Authorization approved" },
  { value: "alternate_benefit_found", label: "Alternate benefit found" },
  { value: "coverage_denied", label: "Coverage denied" },
  { value: "patient_action_required", label: "Patient action required" }
];
const prescriberIssueSubtypeOptions: Array<{ value: PrescriberIssueSubtype; label: string }> = [
  { value: "clarification_needed", label: "Clarification needed" },
  { value: "therapy_change_request", label: "Therapy change request" },
  { value: "missing_signature", label: "Missing signature" },
  { value: "dosage_verification", label: "Dosage verification" },
  { value: "refill_approval", label: "Refill approval" },
  { value: "substitution_approval", label: "Substitution approval" },
  { value: "patient_safety_question", label: "Patient safety question" },
  { value: "other", label: "Other" }
];
const prescriberOutreachChannelOptions: readonly PrescriberOutreachChannel[] = ["phone", "fax", "ehr", "email", "other"];
const prescriberResolutionOptions: Array<{ value: PrescriberResolution; label: string }> = [
  { value: "clarification_received", label: "Clarification received" },
  { value: "change_approved", label: "Change approved" },
  { value: "refill_approved", label: "Refill approved" },
  { value: "prescriber_denied", label: "Prescriber denied" },
  { value: "patient_action_required", label: "Patient action required" }
];
const inventoryIssueSubtypeOptions: Array<{ value: InventoryIssueSubtype; label: string }> = [
  { value: "manufacturer_backorder", label: "Manufacturer backorder" },
  { value: "local_out_of_stock", label: "Local out of stock" },
  { value: "cold_chain_delay", label: "Cold chain delay" },
  { value: "partial_fill_only", label: "Partial fill only" },
  { value: "ndc_substitution_review", label: "NDC substitution review" },
  { value: "supplier_delay", label: "Supplier delay" },
  { value: "damaged_inventory", label: "Damaged inventory" },
  { value: "other", label: "Other" }
];
const supplierOutreachChannelOptions: readonly SupplierOutreachChannel[] = ["phone", "portal", "email", "wholesaler_api", "other"];
const inventoryResolutionOptions: Array<{ value: InventoryResolution; label: string }> = [
  { value: "stock_confirmed", label: "Stock confirmed" },
  { value: "restock_eta_confirmed", label: "Restock ETA confirmed" },
  { value: "partial_fill_available", label: "Partial fill available" },
  { value: "substitution_available", label: "Substitution available" },
  { value: "inventory_unavailable", label: "Inventory unavailable" },
  { value: "patient_action_required", label: "Patient action required" }
];
const schedulingFulfillmentIssueSubtypeOptions: Array<{ value: SchedulingFulfillmentIssueSubtype; label: string }> = [
  { value: "delivery_window_coordination", label: "Delivery window coordination" },
  { value: "pickup_appointment_needed", label: "Pickup appointment needed" },
  { value: "address_confirmation", label: "Address confirmation" },
  { value: "signature_requirement", label: "Signature requirement" },
  { value: "courier_capacity_delay", label: "Courier capacity delay" },
  { value: "weather_disruption", label: "Weather disruption" },
  { value: "missed_handoff", label: "Missed handoff" },
  { value: "other", label: "Other" }
];
const schedulingOutreachChannelOptions: readonly SchedulingOutreachChannel[] = [
  "courier",
  "phone",
  "sms",
  "email",
  "portal",
  "other"
];
const schedulingFulfillmentResolutionOptions: Array<{ value: SchedulingFulfillmentResolution; label: string }> = [
  { value: "delivery_scheduled", label: "Delivery scheduled" },
  { value: "pickup_scheduled", label: "Pickup scheduled" },
  { value: "address_confirmed", label: "Address confirmed" },
  { value: "rescheduled_after_miss", label: "Rescheduled after miss" },
  { value: "unable_to_schedule", label: "Unable to schedule" },
  { value: "patient_action_required", label: "Patient action required" }
];
const shipmentIssueSubtypeOptions: Array<{ value: ShipmentIssueSubtype; label: string }> = [
  { value: "carrier_scan_missing", label: "Carrier scan missing" },
  { value: "delivery_failed", label: "Delivery failed" },
  { value: "damaged_in_transit", label: "Damaged in transit" },
  { value: "temperature_excursion", label: "Temperature excursion" },
  { value: "returned_to_sender", label: "Returned to sender" },
  { value: "signature_failed", label: "Signature failed" },
  { value: "other", label: "Other" }
];
const carrierOutreachChannelOptions: readonly CarrierOutreachChannel[] = ["carrier_portal", "phone", "email", "patient", "other"];
const shipmentResolutionOptions: Array<{ value: ShipmentResolution; label: string }> = [
  { value: "tracking_restored", label: "Tracking restored" },
  { value: "redelivery_scheduled", label: "Redelivery scheduled" },
  { value: "pickup_converted", label: "Pickup converted" },
  { value: "replacement_required", label: "Replacement required" },
  { value: "returned_to_sender_confirmed", label: "Returned to sender confirmed" },
  { value: "patient_action_required", label: "Patient action required" }
];
const outreachChannelOptions = ["phone", "sms", "email", "portal", "other"] as const;
const outreachResolutionOptions: Array<{ value: OutreachResolution; label: string }> = [
  { value: "resolved_after_reply", label: "Resolved after reply" },
  { value: "closed_alternate_channel", label: "Closed by alternate channel" },
  { value: "unable_to_reach", label: "Unable to reach patient" }
];
const operationalExceptionFamilyCards: Array<{
  family: OperationalExceptionFamily;
  label: string;
  description: string;
}> = [
  { family: "insurance", label: "Insurance", description: "Use tighter timers when payer work becomes the bottleneck." },
  { family: "prescriber", label: "Prescriber", description: "Tune provider clarification SLAs and stale watch windows." },
  { family: "inventory", label: "Inventory", description: "Adjust inventory exception urgency and stale escalation timing." },
  { family: "scheduling", label: "Scheduling", description: "Handle delivery and pickup coordination with separate timers." },
  { family: "shipment", label: "Shipment", description: "Speed up carrier exception recovery with dedicated thresholds." },
  { family: "outreach", label: "Outreach", description: "Set distinct timing for unresolved patient outreach work." },
  { family: "patient_response", label: "Patient response", description: "Control follow-up pacing when the patient must reply." }
];

function canRetryNotification(notification: NotificationRecord) {
  return (
    (notification.status === "pending" || notification.status === "failed") &&
    notification.attemptCount < notification.maxAttempts
  );
}

function getLatestAuthNotification(
  notifications: NotificationRecord[],
  userId: string,
  sourceEventType: "user.invited" | "user.password_reset_requested"
) {
  const matches = notifications.filter(
    (notification) =>
      notification.recipientId === userId && notification.sourceEventType === sourceEventType
  );

  return matches.find((notification) => notification.channel === "email") ?? matches[0];
}

function getTokenState(expiresAt?: string) {
  if (!expiresAt) {
    return "none";
  }

  return Date.parse(expiresAt) > Date.now() ? "active" : "expired";
}

function isPatientFacingNotification(notification: NotificationRecord) {
  return (
    notification.sourceEventType === "prescription.created" ||
    notification.sourceEventType === "prescription.status_changed"
  );
}

function getPatientTimelineTimestamp(notification: NotificationRecord) {
  return notification.deliveredAt ?? notification.lastAttemptAt ?? notification.createdAt;
}

function isEscalationNotification(notification: NotificationRecord) {
  return (
    notification.sourceEventType === "prescription.workflow_updated" ||
    notification.sourceEventType === "prescription.escalated" ||
    notification.sourceEventType === "prescription.patient_responded" ||
    notification.sourceEventType === "prescription.provider_responded" ||
    notification.sourceEventType === "operations.analytics_threshold"
  );
}

function formatQueueAge(value: string) {
  const hours = Math.max(0, (Date.now() - Date.parse(value)) / (1000 * 60 * 60));

  if (hours < 24) {
    return `${Math.max(1, Math.round(hours))}h`;
  }

  return `${Math.max(1, Math.round(hours / 24))}d`;
}

function formatStatusLabel(value: string) {
  return value.replaceAll("_", " ");
}

function formatWorkflowReason(reason?: string) {
  return reason ? reason.replaceAll("_", " ") : "none";
}

function formatSourceChannel(value?: PrescriptionSourceMetadata["sourceChannel"]) {
  return value ? value.replaceAll("_", " ") : "unknown";
}

function formatOutreachResolution(value?: OutreachResolution) {
  return value ? value.replaceAll("_", " ") : "none";
}

function formatInsuranceResolution(value?: InsuranceResolution) {
  return value ? value.replaceAll("_", " ") : "none";
}

function formatInsuranceSubtype(value?: InsuranceIssueSubtype) {
  return value ? value.replaceAll("_", " ") : "none";
}

function formatPrescriberResolution(value?: PrescriberResolution) {
  return value ? value.replaceAll("_", " ") : "none";
}

function formatPrescriberSubtype(value?: PrescriberIssueSubtype) {
  return value ? value.replaceAll("_", " ") : "none";
}

function formatInventoryResolution(value?: InventoryResolution) {
  return value ? value.replaceAll("_", " ") : "none";
}

function formatInventorySubtype(value?: InventoryIssueSubtype) {
  return value ? value.replaceAll("_", " ") : "none";
}

function formatSchedulingFulfillmentSubtype(value?: SchedulingFulfillmentIssueSubtype) {
  return value ? value.replaceAll("_", " ") : "none";
}

function formatSchedulingFulfillmentResolution(value?: SchedulingFulfillmentResolution) {
  return value ? value.replaceAll("_", " ") : "none";
}

function formatShipmentIssueSubtype(value?: ShipmentIssueSubtype) {
  return value ? value.replaceAll("_", " ") : "none";
}

function formatShipmentResolution(value?: ShipmentResolution) {
  return value ? value.replaceAll("_", " ") : "none";
}

function buildPrescriptionSourceSummary(item: PharmacistQueueItem) {
  const sourceMetadata = item.prescription.sourceMetadata;

  if (!sourceMetadata) {
    return "Source metadata not captured";
  }

  const segments = [
    `Origin ${sourceMetadata.originatorRole}`,
    `channel ${formatSourceChannel(sourceMetadata.sourceChannel)}`
  ];

  if (sourceMetadata.sourceLabel) {
    segments.push(sourceMetadata.sourceLabel);
  }

  if (sourceMetadata.externalReferenceId) {
    segments.push(`ref ${sourceMetadata.externalReferenceId}`);
  }

  return segments.join(" | ");
}

function buildProviderContactSummary(item: PharmacistQueueItem) {
  const prescriber = item.prescription.sourceMetadata?.prescriber;

  if (!prescriber) {
    return null;
  }

  const segments = [prescriber.prescriberName];

  if (prescriber.practiceName) {
    segments.push(prescriber.practiceName);
  }

  if (prescriber.email) {
    segments.push(prescriber.email);
  } else if (prescriber.ehrMailbox) {
    segments.push(prescriber.ehrMailbox);
  }

  if (prescriber.phone) {
    segments.push(`phone ${prescriber.phone}`);
  }

  if (prescriber.fax) {
    segments.push(`fax ${prescriber.fax}`);
  }

  if (prescriber.npi) {
    segments.push(`NPI ${prescriber.npi}`);
  }

  return segments.join(" | ");
}

function buildProviderCoordinationStatus(item: PharmacistQueueItem) {
  if (item.worklist.providerResponseNeedsReview) {
    return "provider replied and needs review";
  }

  if (item.prescriberResolution?.resolution ?? item.prescription.prescriberResolution) {
    return formatPrescriberResolution(item.prescriberResolution?.resolution ?? item.prescription.prescriberResolution);
  }

  if (item.prescription.workflowStateReason === "provider_question") {
    return "waiting for prescriber follow-up";
  }

  if (item.prescriberIssueSubtype ?? item.prescription.prescriberIssueSubtype) {
    return `tracking ${formatPrescriberSubtype(item.prescriberIssueSubtype ?? item.prescription.prescriberIssueSubtype)}`;
  }

  if (item.prescription.sourceMetadata?.originatorRole === "prescriber") {
    return "provider-originated intake";
  }

  return null;
}

function buildProviderCoordinationNote(item: PharmacistQueueItem) {
  if (item.latestProviderResponse?.message) {
    return item.latestProviderResponse.message;
  }

  const resolutionNote = item.prescriberResolution?.note ?? item.prescription.prescriberResolutionNote;

  if (resolutionNote) {
    return resolutionNote;
  }

  if (item.prescription.workflowStateReason === "provider_question" && item.prescription.workflowStateNote) {
    return item.prescription.workflowStateNote;
  }

  return null;
}

function buildProviderReplyReviewSummary(item: PharmacistQueueItem) {
  if (!item.latestProviderResponse || item.worklist.providerResponseNeedsReview) {
    return null;
  }

  const resolvedAt = item.prescriberResolution?.resolvedAt ?? item.prescription.prescriberResolvedAt;
  const resolvedBy = item.prescriberResolution?.resolvedBy ?? item.prescription.prescriberResolvedBy;
  const resolution = item.prescriberResolution?.resolution ?? item.prescription.prescriberResolution;

  if (!resolvedAt || !resolvedBy || !resolution) {
    return null;
  }

  if (Date.parse(resolvedAt) < Date.parse(item.latestProviderResponse.respondedAt)) {
    return null;
  }

  return `reviewed by ${resolvedBy} on ${new Date(resolvedAt).toLocaleString()} | ${formatPrescriberResolution(resolution)}`;
}

function buildProviderNextStepLabel(item: PharmacistQueueItem) {
  if (item.prescription.workflowStateReason === "provider_question") {
    return "still waiting on provider-side follow-up";
  }

  switch (item.prescription.status) {
    case "received":
    case "under_review":
      return "back with pharmacist review";
    case "payment_pending":
      return "moved into payment or coverage confirmation";
    case "ready_for_fulfillment":
      return "ready for fulfillment prep";
    case "shipped":
      return "already completed through shipment";
  }
}

function buildLatestPrescriberOutreachSummary(item: PharmacistQueueItem) {
  const latestAttempt = item.recentPrescriberOutreachAttempts?.[0];

  if (!latestAttempt) {
    return null;
  }

  return `${new Date(latestAttempt.attemptedAt).toLocaleString()} | ${latestAttempt.channel} | ${latestAttempt.attemptedBy}`;
}

function formatWorklistLabel(item: PharmacistQueueItem) {
  if (item.worklist.patientResponseNeedsReview) {
    return "Patient replied";
  }

  if (item.worklist.providerResponseNeedsReview) {
    return "Provider replied";
  }

  if (item.worklist.executionBucket === "watch") {
    return item.worklist.awaitingExternalResponse ? "Awaiting response" : "Watch queue";
  }

  return "Active queue";
}

function formatAnalyticsAge(hours?: number) {
  if (hours === undefined) {
    return "none";
  }

  if (hours < 24) {
    return `${Math.max(1, Math.round(hours))}h`;
  }

  return `${Math.max(1, Math.round(hours / 24))}d`;
}

function formatSignedDelta(value: number) {
  return `${value > 0 ? "+" : ""}${value}`;
}

function summarizeFamilyPolicy(settingsView: OperationalSettingsView, family: OperationalExceptionFamily) {
  const policy = settingsView.workflowPolicy.familyPolicies[family];
  return `${policy.stageSlaHours.received}/${policy.stageSlaHours.underReview}/${policy.stageSlaHours.paymentPending}/${policy.stageSlaHours.readyForFulfillment}h SLA | stale ${policy.escalationPolicy.staleBlockedHours}/${policy.escalationPolicy.stalePausedHours}h | patient ${policy.patientResponseAutomation.reminderIntervalHours}/${policy.patientResponseAutomation.escalationHours}/${policy.patientResponseAutomation.maxReminders}`;
}

function familyPolicyMatchesDefault(settingsView: OperationalSettingsView, family: OperationalExceptionFamily) {
  const familyPolicy = settingsView.workflowPolicy.familyPolicies[family];
  const defaultPolicy = settingsView.workflowPolicy;

  return (
    familyPolicy.stageSlaHours.received === defaultPolicy.stageSlaHours.received &&
    familyPolicy.stageSlaHours.underReview === defaultPolicy.stageSlaHours.underReview &&
    familyPolicy.stageSlaHours.paymentPending === defaultPolicy.stageSlaHours.paymentPending &&
    familyPolicy.stageSlaHours.readyForFulfillment === defaultPolicy.stageSlaHours.readyForFulfillment &&
    familyPolicy.escalationPolicy.staleBlockedHours === defaultPolicy.escalationPolicy.staleBlockedHours &&
    familyPolicy.escalationPolicy.stalePausedHours === defaultPolicy.escalationPolicy.stalePausedHours &&
    familyPolicy.patientResponseAutomation.reminderIntervalHours ===
      defaultPolicy.patientResponseAutomation.reminderIntervalHours &&
    familyPolicy.patientResponseAutomation.escalationHours ===
      defaultPolicy.patientResponseAutomation.escalationHours &&
    familyPolicy.patientResponseAutomation.maxReminders ===
      defaultPolicy.patientResponseAutomation.maxReminders
  );
}

function getCustomizedWorkflowFamilies(settingsView: OperationalSettingsView) {
  return operationalExceptionFamilyCards.filter(
    (familyCard) => !familyPolicyMatchesDefault(settingsView, familyCard.family)
  );
}

function getOperationalExceptionFamily(reason?: string): OperationalExceptionFamily | undefined {
  switch (reason) {
    case "insurance_issue":
      return "insurance";
    case "provider_question":
      return "prescriber";
    case "inventory_shortage":
      return "inventory";
    case "fulfillment_delay":
      return "scheduling";
    case "shipment_exception":
      return "shipment";
    case "payment_outreach":
      return "outreach";
    case "patient_response":
      return "patient_response";
    default:
      return undefined;
  }
}

function formatEffectiveQueuePolicy(settingsView: OperationalSettingsView, item: PharmacistQueueItem) {
  const family = getOperationalExceptionFamily(item.prescription.workflowStateReason);

  if (!family) {
    return `default policy | ${settingsView.workflowPolicy.stageSlaHours.received}/${settingsView.workflowPolicy.stageSlaHours.underReview}/${settingsView.workflowPolicy.stageSlaHours.paymentPending}/${settingsView.workflowPolicy.stageSlaHours.readyForFulfillment}h SLA | stale ${settingsView.workflowPolicy.escalationPolicy.staleBlockedHours}/${settingsView.workflowPolicy.escalationPolicy.stalePausedHours}h`;
  }

  return `${family.replaceAll("_", " ")} policy | ${summarizeFamilyPolicy(settingsView, family)}`;
}

function formatSettingsHistoryDetail(key: string, value: string) {
  if (key === "defaultStageSlaHours") {
    return `Default stage SLAs: ${value}`;
  }

  if (key === "defaultEscalationPolicy") {
    return `Default stale windows: ${value}`;
  }

  if (key === "defaultPatientResponseAutomation") {
    return `Default patient-response automation: ${value}`;
  }

  if (key.startsWith("familyPolicy_")) {
    const family = key.replace("familyPolicy_", "").replaceAll("_", " ");
    return `${family}: ${value}`;
  }

  return `${key}: ${value}`;
}

function buildQueueSummary(
  queue: PharmacistQueueItem[],
  settings?: OperationalSettingsView | null
) {
  const activeQueue = queue.filter(
    (item) =>
      (item.prescription.status !== "shipped" || item.prescription.workflowStateReason === "shipment_exception") &&
      item.worklist.executionBucket === "active"
  );
  const watchQueue = queue.filter(
    (item) =>
      (item.prescription.status !== "shipped" || item.prescription.workflowStateReason === "shipment_exception") &&
      item.worklist.executionBucket === "watch"
  );
  const blockedQueue = watchQueue.filter((item) => item.prescription.workflowState === "blocked");
  const pausedQueue = watchQueue.filter((item) => item.prescription.workflowState === "paused");
  const unownedQueue = activeQueue.filter((item) => !item.prescription.assignedPharmacistUsername);
  const overdueQueue = activeQueue.filter((item) => item.worklist.agingBucket === "overdue");
  const awaitingExternalQueue = watchQueue.filter((item) => item.worklist.awaitingExternalResponse);
  const patientReplyQueue = activeQueue.filter((item) => item.worklist.patientResponseNeedsReview);
  const providerReplyQueue = queue.filter(
    (item) =>
      (item.prescription.status !== "shipped" || item.prescription.workflowStateReason === "shipment_exception") &&
      item.worklist.providerResponseNeedsReview
  );
  const pharmacistCounts = activeQueue.reduce<Record<string, number>>((summary, item) => {
    const owner = item.prescription.assignedPharmacistUsername;

    if (!owner) {
      return summary;
    }

    summary[owner] = (summary[owner] ?? 0) + 1;
    return summary;
  }, {});
  const overloadedPharmacist = Object.entries(pharmacistCounts).sort((left, right) => right[1] - left[1])[0];
  const staleEscalations = watchQueue.filter((item) => {
    const workflowUpdatedAt = item.prescription.workflowStateUpdatedAt;

    if (!workflowUpdatedAt) {
      return false;
    }

    const ageHours = (Date.now() - Date.parse(workflowUpdatedAt)) / (1000 * 60 * 60);
    const staleBlockedHours = settings?.workflowPolicy.escalationPolicy.staleBlockedHours ?? 2;
    const stalePausedHours = settings?.workflowPolicy.escalationPolicy.stalePausedHours ?? 4;
    return (
      (item.prescription.workflowState === "blocked" && ageHours >= staleBlockedHours) ||
      (item.prescription.workflowState === "paused" && ageHours >= stalePausedHours)
    );
  });

  return {
    activeQueueCount: activeQueue.length,
    watchQueueCount: watchQueue.length,
    blockedCount: blockedQueue.length,
    pausedCount: pausedQueue.length,
    overdueCount: overdueQueue.length,
    unownedCount: unownedQueue.length,
    awaitingExternalCount: awaitingExternalQueue.length,
    patientReplyCount: patientReplyQueue.length,
    providerReplyCount: providerReplyQueue.length,
    staleEscalations,
    overloadedPharmacist
  };
}

type AdminPageProps = {
  searchParams?: Promise<{
    updated?: string;
    action?: string;
    invite?: string;
    reset?: string;
    settings?: string;
    family?: string;
    username?: string;
    error?: string;
    errorAction?: string;
    prescriptionId?: string;
    filterReason?: string;
    filterOwner?: string;
    filterWorkflowState?: string;
    filterQueue?: string;
    filterPrescriptionId?: string;
  }>;
};

type AdminOperationalQueueFilter = {
  filterReason?: string;
  filterOwner?: string;
  filterWorkflowState?: string;
  filterQueue?: string;
  filterPrescriptionId?: string;
};

function buildAdminHref(filter: AdminOperationalQueueFilter) {
  const params = new URLSearchParams();

  if (filter.filterReason?.trim()) {
    params.set("filterReason", filter.filterReason.trim());
  }

  if (filter.filterOwner?.trim()) {
    params.set("filterOwner", filter.filterOwner.trim());
  }

  if (filter.filterWorkflowState?.trim()) {
    params.set("filterWorkflowState", filter.filterWorkflowState.trim());
  }

  if (filter.filterQueue?.trim()) {
    params.set("filterQueue", filter.filterQueue.trim());
  }

  if (filter.filterPrescriptionId?.trim()) {
    params.set("filterPrescriptionId", filter.filterPrescriptionId.trim());
  }

  const query = params.toString();
  return query ? `/admin?${query}#operations-queue` : "/admin#operations-queue";
}

function matchesAdminOperationalFilter(item: PharmacistQueueItem, filter: AdminOperationalQueueFilter) {
  if (filter.filterPrescriptionId?.trim() && item.prescription.id !== filter.filterPrescriptionId.trim()) {
    return false;
  }

  if (filter.filterReason?.trim()) {
    const reason = filter.filterReason.trim();
    const subtypeMatches =
      item.insuranceIssueSubtype === reason ||
      item.prescription.insuranceIssueSubtype === reason ||
      item.prescriberIssueSubtype === reason ||
      item.prescription.prescriberIssueSubtype === reason ||
      item.inventoryIssueSubtype === reason ||
      item.prescription.inventoryIssueSubtype === reason ||
      item.schedulingFulfillmentIssueSubtype === reason ||
      item.prescription.schedulingFulfillmentIssueSubtype === reason ||
      item.shipmentIssueSubtype === reason ||
      item.prescription.shipmentIssueSubtype === reason ||
      item.outreachResolution?.resolution === reason ||
      item.prescription.outreachResolution === reason;

    if (item.prescription.workflowStateReason !== reason && !subtypeMatches) {
      return false;
    }
  }

  if (filter.filterOwner?.trim()) {
    const owner = filter.filterOwner.trim();

    if (owner === "unassigned") {
      if (item.prescription.assignedPharmacistUsername) {
        return false;
      }
    } else if (item.prescription.assignedPharmacistUsername !== owner) {
      return false;
    }
  }

  if (filter.filterWorkflowState?.trim() && item.prescription.workflowState !== filter.filterWorkflowState.trim()) {
    return false;
  }

  if (filter.filterQueue?.trim()) {
    const queueFilter = filter.filterQueue.trim();

    if (queueFilter === "watch" && item.worklist.executionBucket !== "watch") {
      return false;
    }

    if (queueFilter === "overdue" && item.worklist.agingBucket !== "overdue") {
      return false;
    }

    if (queueFilter === "patient_replies" && !item.worklist.patientResponseNeedsReview) {
      return false;
    }

    if (queueFilter === "provider_replies" && !item.worklist.providerResponseNeedsReview) {
      return false;
    }

    if (queueFilter === "unowned" && item.prescription.assignedPharmacistUsername) {
      return false;
    }

    if (queueFilter === "shipment_exception" && item.prescription.workflowStateReason !== "shipment_exception") {
      return false;
    }

    if (queueFilter === "awaiting_external" && !item.worklist.awaitingExternalResponse) {
      return false;
    }
  }

  return true;
}

export default async function AdminPage({ searchParams }: AdminPageProps) {
  const token = await getToken();
  const session = verifySessionToken(token);
  const resolvedSearchParams = await searchParams;
  const adminSuccessAction = resolvedSearchParams?.action?.trim() ?? resolvedSearchParams?.settings?.trim();
  const successUsername = resolvedSearchParams?.username?.trim();
  const successFamily = resolvedSearchParams?.family?.trim();
  const successPrescriptionId = resolvedSearchParams?.prescriptionId?.trim();
  const adminSuccessMessage = formatAdminSuccessMessage(
    adminSuccessAction,
    successUsername,
    successFamily,
    successPrescriptionId
  );
  const adminError = resolvedSearchParams?.error?.trim();
  const adminErrorAction = resolvedSearchParams?.errorAction?.trim();
  const adminQueueFilter: AdminOperationalQueueFilter = {
    filterReason: resolvedSearchParams?.filterReason?.trim(),
    filterOwner: resolvedSearchParams?.filterOwner?.trim(),
    filterWorkflowState: resolvedSearchParams?.filterWorkflowState?.trim(),
    filterQueue: resolvedSearchParams?.filterQueue?.trim(),
    filterPrescriptionId: resolvedSearchParams?.filterPrescriptionId?.trim()
  };

  if (!session || session.role !== "admin") {
    return (
      <main className="shell">
        <section className="panel authPanel">
          <p className="eyebrow">Admin Access</p>
          <h1>Admin role required</h1>
          <p className="lede">
            Sign in with an admin account to manage users and inspect generated notifications.
          </p>
        </section>
      </main>
    );
  }

  const [users, auditLog, notifications, queue, analytics, settingsView] = await Promise.all([
    loadUsers(),
    loadAuditLog(),
    loadNotifications(),
    loadQueue(),
    loadOperationalAnalytics(),
    loadOperationalSettings()
  ]);
  const queueSummary = buildQueueSummary(queue, settingsView);
  const pharmacists = users.filter((user) => user.role === "pharmacist" && user.status === "active");
  const escalationNotifications = notifications.filter(isEscalationNotification);
  const settingsAuditLog = auditLog
    .filter((entry) => entry.targetType === "settings")
    .sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt))
    .slice(0, 8);
  const authHistory = selectRecentAdminAuthHistory(auditLog);
  const operationsQueueSource: PharmacistQueueItem[] = selectAdminOperationsQueueSource(queue, adminQueueFilter);
  const operationsQueue = operationsQueueSource
    .filter((item) => matchesAdminOperationalFilter(item, adminQueueFilter))
    .sort((left, right) => right.worklist.priorityScore - left.worklist.priorityScore);
  const hasAdminQueueFilter = Boolean(
    adminQueueFilter.filterReason ||
      adminQueueFilter.filterOwner ||
      adminQueueFilter.filterWorkflowState ||
      adminQueueFilter.filterQueue ||
      adminQueueFilter.filterPrescriptionId
  );

  return (
    <main className="shell">
      <section className="panel">
        <p className="eyebrow">Admin Console</p>
        <h1>Run the pharmacy control tower across blocked, overdue, and unowned work</h1>
        <p className="lede">
          This view gives operations leads one place to see stalled prescriptions, rebalance owners,
          and intervene before service levels slip.
        </p>
        {adminSuccessMessage ? <p className="successCopy">{adminSuccessMessage}</p> : null}
        {adminError ? <p className="errorCopy">{formatAdminErrorMessage(adminErrorAction, adminError)}</p> : null}
      </section>

      <section className="dashboardGrid">
        <article className="panel queueCard">
          <p className="eyebrow">Active Queue</p>
          <h2>{queueSummary.activeQueueCount}</h2>
          <p className="mutedCopy">Active prescriptions still expected to move inside the SLA lane.</p>
        </article>
        <article className="panel queueCard overdueQueueCard">
          <p className="eyebrow">Overdue</p>
          <h2>{queueSummary.overdueCount}</h2>
          <p className="mutedCopy">Active prescriptions already beyond their current operational target.</p>
        </article>
        <article className="panel queueCard">
          <p className="eyebrow">Blocked</p>
          <h2>{queueSummary.blockedCount}</h2>
          <p className="mutedCopy">Work that needs escalation or cross-team intervention to unblock.</p>
        </article>
        <article className="panel queueCard">
          <p className="eyebrow">Paused</p>
          <h2>{queueSummary.pausedCount}</h2>
          <p className="mutedCopy">Work intentionally snoozed until a later operational handoff point.</p>
        </article>
        <article className="panel queueCard">
          <p className="eyebrow">Watch Queue</p>
          <h2>{queueSummary.watchQueueCount}</h2>
          <p className="mutedCopy">Paused and blocked prescriptions currently outside the active SLA lane.</p>
        </article>
        <article className="panel queueCard criticalQueueCard">
          <p className="eyebrow">Escalations</p>
          <h2>{queueSummary.staleEscalations.length}</h2>
          <p className="mutedCopy">
            Blocked for {settingsView?.workflowPolicy.escalationPolicy.staleBlockedHours ?? 2}h+ or paused for{" "}
            {settingsView?.workflowPolicy.escalationPolicy.stalePausedHours ?? 4}h+ and ready for manager attention.
          </p>
        </article>
        <article className="panel queueCard">
          <p className="eyebrow">Awaiting Response</p>
          <h2>{queueSummary.awaitingExternalCount}</h2>
          <p className="mutedCopy">Watch-queue prescriptions waiting on patient, payer, prescriber, or fulfillment follow-up.</p>
        </article>
        <article className="panel queueCard">
          <p className="eyebrow">Patient Replies</p>
          <h2>{queueSummary.patientReplyCount}</h2>
          <p className="mutedCopy">Patients who answered and are ready for pharmacist follow-through now.</p>
          <a href={buildAdminHref({ filterQueue: "patient_replies" })} className="filterChip">Open patient replies</a>
        </article>
        <article className="panel queueCard">
          <p className="eyebrow">Provider Replies</p>
          <h2>{queueSummary.providerReplyCount}</h2>
          <p className="mutedCopy">Prescribers who answered through the secure link and now need pharmacist follow-through.</p>
          <a href={buildAdminHref({ filterQueue: "provider_replies" })} className="filterChip">Open provider replies</a>
        </article>
        <article className="panel queueCard">
          <p className="eyebrow">Unowned Active</p>
          <h2>{queueSummary.unownedCount}</h2>
          <p className="mutedCopy">Active prescriptions without a pharmacist owner assigned yet.</p>
        </article>
        <article className="panel queueCard">
          <p className="eyebrow">Most Loaded</p>
          <h2>{queueSummary.overloadedPharmacist?.[0] ?? "None"}</h2>
          <p className="mutedCopy">
            {queueSummary.overloadedPharmacist
              ? `${queueSummary.overloadedPharmacist[1]} active prescriptions currently assigned.`
              : "No active pharmacist ownership concentration right now."}
          </p>
        </article>
      </section>

      <section className="panel">
        <p className="eyebrow">Escalation Alerts</p>
        <h2>Stale blocked and paused prescriptions</h2>
        <div className="timeline">
          {queueSummary.staleEscalations.length > 0 ? (
            queueSummary.staleEscalations.map((item) => (
              <article className="timelineItem unreadAlertItem" key={`alert-${item.prescription.id}`}>
                <h2>{item.prescription.id}</h2>
                <p>
                  {item.patient.firstName} {item.patient.lastName} | {item.prescription.medicationName}
                </p>
                <p>
                  workflow: {formatStatusLabel(item.prescription.workflowState)} | reason:{" "}
                  {formatWorkflowReason(item.prescription.workflowStateReason)}
                </p>
                <p>
                  owner: {item.prescription.assignedPharmacistUsername ?? "unassigned"} | updated{" "}
                  {item.prescription.workflowStateUpdatedAt
                    ? `${formatQueueAge(item.prescription.workflowStateUpdatedAt)} ago`
                    : "recently"}
                </p>
                {item.prescription.workflowStateNote ? <p className="handoffNote">{item.prescription.workflowStateNote}</p> : null}
              </article>
            ))
          ) : (
            <article className="timelineItem">
              <h2>No stale escalations</h2>
              <p>Blocked and paused work is currently within the control-tower attention window.</p>
            </article>
          )}
        </div>
      </section>

      {analytics ? (
        <>
          {settingsView ? (
            <section className="panel">
              <p className="eyebrow">Alert Settings</p>
              <h2>Configure analytics thresholds used by the admin sweep</h2>
              <p className="mutedCopy">
                Loaded {new Date(settingsView.generatedAt).toLocaleString()}.
                {" "}
                Last updated {new Date(settingsView.updatedAt).toLocaleString()}
                {settingsView.updatedBy ? ` by ${settingsView.updatedBy}` : ""}.
              </p>
              {(() => {
                const customizedFamilies = getCustomizedWorkflowFamilies(settingsView);

                return (
                  <div className="dashboardGrid">
                    <article className="panel queueCard">
                      <p className="eyebrow">Customized Families</p>
                      <h2>{customizedFamilies.length}</h2>
                      <p className="mutedCopy">
                        {customizedFamilies.length === 0
                          ? "Every exception family currently matches the default workflow policy."
                          : `${customizedFamilies.length} exception famil${customizedFamilies.length === 1 ? "y is" : "ies are"} using custom timing.`}
                      </p>
                    </article>
                    <article className="panel queueCard">
                      <p className="eyebrow">Custom Policy Scope</p>
                      <h2>{customizedFamilies.length > 0 ? customizedFamilies.map((family) => family.label).join(", ") : "None"}</h2>
                      <p className="mutedCopy">
                        {customizedFamilies.length > 0
                          ? "These families diverge from the global defaults shown above."
                          : "No family-specific overrides are active right now."}
                      </p>
                      {customizedFamilies.length > 0 ? (
                        <form action={resetAllOperationalWorkflowFamilyPolicySettings} className="queueForm">
                          <label>
                            <input name="confirmResetAllFamilyPolicies" type="checkbox" value="yes" />
                            Confirm reset of all customized families
                          </label>
                          <button type="submit" className="secondary">Reset all to default</button>
                        </form>
                      ) : null}
                    </article>
                  </div>
                );
              })()}
              <form action={updateOperationalThresholdSettings} className="form">
                <div className="dashboardGrid">
                  <article className="panel queueCard">
                    <p className="eyebrow">Blocked backlog</p>
                    <label>
                      Alert when blocked count reaches
                      <input
                        name="blockedBacklogCount"
                        type="number"
                        min={1}
                        step={1}
                        defaultValue={settingsView.analyticsAlertThresholds.blockedBacklogCount}
                      />
                    </label>
                  </article>
                  <article className="panel queueCard">
                    <p className="eyebrow">Shipment health</p>
                    <label>
                      Minimum open shipment exceptions
                      <input
                        name="shipmentHealthMinimumOpenCount"
                        type="number"
                        min={1}
                        step={1}
                        defaultValue={settingsView.analyticsAlertThresholds.shipmentHealthMinimumOpenCount}
                      />
                    </label>
                    <fieldset className="queueForm">
                      <legend>Trigger on health signals</legend>
                      <label>
                        <input
                          name="shipmentHealthSignals"
                          type="checkbox"
                          value="watch"
                          defaultChecked={settingsView.analyticsAlertThresholds.shipmentHealthSignals.includes("watch")}
                        />
                        watch
                      </label>
                      <label>
                        <input
                          name="shipmentHealthSignals"
                          type="checkbox"
                          value="worsening"
                          defaultChecked={settingsView.analyticsAlertThresholds.shipmentHealthSignals.includes("worsening")}
                        />
                        worsening
                      </label>
                    </fieldset>
                  </article>
                  <article className="panel queueCard">
                    <p className="eyebrow">Owner overload</p>
                    <label>
                      Active prescriptions
                      <input
                        name="ownerOverloadActiveCount"
                        type="number"
                        min={1}
                        step={1}
                        defaultValue={settingsView.analyticsAlertThresholds.ownerOverloadActiveCount}
                      />
                    </label>
                    <label>
                      Blocked prescriptions
                      <input
                        name="ownerOverloadBlockedCount"
                        type="number"
                        min={1}
                        step={1}
                        defaultValue={settingsView.analyticsAlertThresholds.ownerOverloadBlockedCount}
                      />
                    </label>
                    <label>
                      Overdue prescriptions
                      <input
                        name="ownerOverloadOverdueCount"
                        type="number"
                        min={1}
                        step={1}
                        defaultValue={settingsView.analyticsAlertThresholds.ownerOverloadOverdueCount}
                      />
                    </label>
                    <label>
                      Patient replies needing review
                      <input
                        name="ownerOverloadPatientReplyCount"
                        type="number"
                        min={1}
                        step={1}
                        defaultValue={settingsView.analyticsAlertThresholds.ownerOverloadPatientReplyCount}
                      />
                    </label>
                  </article>
                </div>
                <button type="submit">Save alert settings</button>
              </form>
              <form action={updateOperationalWorkflowPolicySettings} className="form">
                <div className="dashboardGrid">
                  <article className="panel queueCard">
                    <p className="eyebrow">Stage SLAs</p>
                    <label>
                      Received
                      <input name="receivedSlaHours" type="number" min={1} step={1} defaultValue={settingsView.workflowPolicy.stageSlaHours.received} />
                    </label>
                    <label>
                      Under review
                      <input name="underReviewSlaHours" type="number" min={1} step={1} defaultValue={settingsView.workflowPolicy.stageSlaHours.underReview} />
                    </label>
                    <label>
                      Payment pending
                      <input name="paymentPendingSlaHours" type="number" min={1} step={1} defaultValue={settingsView.workflowPolicy.stageSlaHours.paymentPending} />
                    </label>
                    <label>
                      Ready for fulfillment
                      <input name="readyForFulfillmentSlaHours" type="number" min={1} step={1} defaultValue={settingsView.workflowPolicy.stageSlaHours.readyForFulfillment} />
                    </label>
                  </article>
                  <article className="panel queueCard">
                    <p className="eyebrow">Escalation windows</p>
                    <label>
                      Blocked becomes stale after
                      <input name="staleBlockedHours" type="number" min={1} step={1} defaultValue={settingsView.workflowPolicy.escalationPolicy.staleBlockedHours} />
                    </label>
                    <label>
                      Paused becomes stale after
                      <input name="stalePausedHours" type="number" min={1} step={1} defaultValue={settingsView.workflowPolicy.escalationPolicy.stalePausedHours} />
                    </label>
                  </article>
                  <article className="panel queueCard">
                    <p className="eyebrow">Patient response automation</p>
                    <label>
                      Reminder interval
                      <input name="patientResponseReminderIntervalHours" type="number" min={1} step={1} defaultValue={settingsView.workflowPolicy.patientResponseAutomation.reminderIntervalHours} />
                    </label>
                    <label>
                      Escalation after
                      <input name="patientResponseEscalationHours" type="number" min={1} step={1} defaultValue={settingsView.workflowPolicy.patientResponseAutomation.escalationHours} />
                    </label>
                    <label>
                      Maximum reminders
                      <input name="patientResponseMaxReminders" type="number" min={1} step={1} defaultValue={settingsView.workflowPolicy.patientResponseAutomation.maxReminders} />
                    </label>
                  </article>
                </div>
                <div className="timeline">
                  {operationalExceptionFamilyCards.map((familyCard) => {
                    const policy = settingsView.workflowPolicy.familyPolicies[familyCard.family];
                    const matchesDefault = familyPolicyMatchesDefault(settingsView, familyCard.family);

                    return (
                      <article className="panel queueCard" key={`workflow-family-${familyCard.family}`}>
                        <p className="eyebrow">{familyCard.label}</p>
                        <p className="mutedCopy">{familyCard.description}</p>
                        <p className="mutedCopy">
                          {matchesDefault
                            ? "Matches the default workflow policy."
                            : "Customized for this exception family."}
                        </p>
                        <label>
                          Received
                          <input name={`${familyCard.family}ReceivedSlaHours`} type="number" min={1} step={1} defaultValue={policy.stageSlaHours.received} />
                        </label>
                        <label>
                          Under review
                          <input name={`${familyCard.family}UnderReviewSlaHours`} type="number" min={1} step={1} defaultValue={policy.stageSlaHours.underReview} />
                        </label>
                        <label>
                          Payment pending
                          <input name={`${familyCard.family}PaymentPendingSlaHours`} type="number" min={1} step={1} defaultValue={policy.stageSlaHours.paymentPending} />
                        </label>
                        <label>
                          Ready for fulfillment
                          <input name={`${familyCard.family}ReadyForFulfillmentSlaHours`} type="number" min={1} step={1} defaultValue={policy.stageSlaHours.readyForFulfillment} />
                        </label>
                        <label>
                          Blocked becomes stale after
                          <input name={`${familyCard.family}StaleBlockedHours`} type="number" min={1} step={1} defaultValue={policy.escalationPolicy.staleBlockedHours} />
                        </label>
                        <label>
                          Paused becomes stale after
                          <input name={`${familyCard.family}StalePausedHours`} type="number" min={1} step={1} defaultValue={policy.escalationPolicy.stalePausedHours} />
                        </label>
                        <label>
                          Patient reminder interval
                          <input name={`${familyCard.family}PatientResponseReminderIntervalHours`} type="number" min={1} step={1} defaultValue={policy.patientResponseAutomation.reminderIntervalHours} />
                        </label>
                        <label>
                          Patient response escalation after
                          <input name={`${familyCard.family}PatientResponseEscalationHours`} type="number" min={1} step={1} defaultValue={policy.patientResponseAutomation.escalationHours} />
                        </label>
                        <label>
                          Maximum reminders
                          <input name={`${familyCard.family}PatientResponseMaxReminders`} type="number" min={1} step={1} defaultValue={policy.patientResponseAutomation.maxReminders} />
                        </label>
                        {!matchesDefault ? (
                          <>
                            <label>
                              <input
                                name="confirmResetFamilyPolicy"
                                type="checkbox"
                                value={familyCard.family}
                              />
                              Confirm reset for {familyCard.label}
                            </label>
                            <button
                              type="submit"
                              formAction={resetOperationalWorkflowFamilyPolicySettings}
                              name="resetFamilyPolicy"
                              value={familyCard.family}
                              className="secondary"
                            >
                              Reset to default
                            </button>
                          </>
                        ) : null}
                      </article>
                    );
                  })}
                </div>
                <button type="submit">Save workflow policy</button>
              </form>
            </section>
          ) : null}

          {settingsAuditLog.length > 0 ? (
            <section className="panel">
              <p className="eyebrow">Settings History</p>
              <h2>Recent policy and threshold changes</h2>
              <div className="timeline">
                {settingsAuditLog.map((entry) => (
                  <article className="timelineItem" key={`settings-audit-${entry.id}`}>
                    <h2>{entry.action.replaceAll("_", " ")}</h2>
                    <p>
                      actor: {entry.actorId} | {new Date(entry.createdAt).toLocaleString()}
                    </p>
                    <p className="mutedCopy">
                      {Object.entries(entry.details)
                        .map(([key, value]) => formatSettingsHistoryDetail(key, value))
                        .join(" | ")}
                    </p>
                  </article>
                ))}
              </div>
            </section>
          ) : null}

          {authHistory.length > 0 ? (
            <section className="panel">
              <p className="eyebrow">Auth Activity</p>
              <h2>Recent invite acceptance and password reset completion</h2>
              <div className="timeline">
                {authHistory.map((entry: AuditLogEntry) => (
                  <article className="timelineItem" key={`auth-history-${entry.id}`}>
                    <h2>{formatAdminAuthHistoryAction(entry.action)}</h2>
                    <p>
                      user: {entry.actorId} | {new Date(entry.createdAt).toLocaleString()}
                    </p>
                    <p className="mutedCopy">
                      target: {entry.targetId}
                      {entry.details.acceptedAt
                        ? ` | accepted ${new Date(entry.details.acceptedAt).toLocaleString()}`
                        : ""}
                      {entry.details.completedAt
                        ? ` | completed ${new Date(entry.details.completedAt).toLocaleString()}`
                        : ""}
                    </p>
                  </article>
                ))}
              </div>
            </section>
          ) : null}

          {settingsView ? (
            <section className="panel">
              <p className="eyebrow">Family Policy Snapshot</p>
              <h2>Exception-specific workflow timing now in effect</h2>
              <div className="timeline">
                {operationalExceptionFamilyCards.map((familyCard) => {
                  const matchesDefault = familyPolicyMatchesDefault(settingsView, familyCard.family);

                  return (
                    <article className="timelineItem" key={`family-policy-summary-${familyCard.family}`}>
                      <h2>
                        {familyCard.label}
                        {matchesDefault ? " | default" : " | customized"}
                      </h2>
                      <p>{familyCard.description}</p>
                      <p className="mutedCopy">
                        {matchesDefault ? "Matches default policy." : "Customized policy active."}
                      </p>
                      <p className="mutedCopy">{summarizeFamilyPolicy(settingsView, familyCard.family)}</p>
                    </article>
                  );
                })}
              </div>
            </section>
          ) : null}

          <section className="panel">
            <p className="eyebrow">Operational Analytics</p>
            <h2>Exception-family summaries across live queue and event history</h2>
            <p className="mutedCopy">
              Generated {new Date(analytics.generatedAt).toLocaleString()} from queue, audit, and workflow event data.
            </p>
            <div className="dashboardGrid">
              {analytics.summaryByFamily.map((family) => (
                <article className="panel queueCard" key={`admin-family-${family.family}`}>
                  <p className="eyebrow">{family.label}</p>
                  <h2>{family.totalOpen}</h2>
                  <p className="mutedCopy">
                    blocked {family.blocked} | paused {family.paused} | in progress {family.inProgress}
                  </p>
                  <p className="mutedCopy">
                    awaiting external {family.awaitingExternalCount} | patient action {family.patientActionRequiredCount}
                  </p>
                  <p className="mutedCopy">
                    health {family.healthSignal} | net {formatSignedDelta(family.netChangeLast7Days)} | oldest open {formatAnalyticsAge(family.oldestOpenAgeHours)}
                  </p>
                  <p className="mutedCopy">
                    new 7d {family.newLast7Days} vs prev {family.newPrevious7Days} ({formatSignedDelta(family.intakeDelta)}) | resolved 7d {family.resolvedLast7Days} vs prev {family.resolvedPrevious7Days} ({formatSignedDelta(family.resolutionDelta)})
                  </p>
                  <a
                    href={buildAdminHref({
                      filterReason:
                        family.family === "insurance"
                          ? "insurance_issue"
                          : family.family === "prescriber"
                            ? "provider_question"
                            : family.family === "inventory"
                              ? "inventory_shortage"
                              : family.family === "scheduling"
                                ? "fulfillment_delay"
                                : family.family === "shipment"
                                  ? "shipment_exception"
                                  : family.family === "patient_response"
                                    ? "patient_response"
                                    : "payment_outreach"
                    })}
                    className="filterChip"
                  >
                    Open queue slice
                  </a>
                </article>
              ))}
            </div>
          </section>

          <section className="panel">
            <p className="eyebrow">Backlog Aging</p>
            <h2>Blocked, paused, and shipment-exception backlog views</h2>
            <div className="dashboardGrid">
              <article className="panel queueCard">
                <p className="eyebrow">Blocked</p>
                <h2>{analytics.backlog.blockedCount}</h2>
                <p className="mutedCopy">Current blocked backlog needing intervention.</p>
                <a href={buildAdminHref({ filterWorkflowState: "blocked" })} className="filterChip">Review blocked work</a>
              </article>
              <article className="panel queueCard">
                <p className="eyebrow">Paused</p>
                <h2>{analytics.backlog.pausedCount}</h2>
                <p className="mutedCopy">Paused backlog waiting for the next handoff point.</p>
                <a href={buildAdminHref({ filterWorkflowState: "paused" })} className="filterChip">Review paused work</a>
              </article>
              <article className="panel queueCard">
                <p className="eyebrow">Shipment exceptions</p>
                <h2>{analytics.backlog.shipmentExceptionCount}</h2>
                <p className="mutedCopy">Visible after shipment handoff when delivery recovery is active.</p>
                <a href={buildAdminHref({ filterQueue: "shipment_exception" })} className="filterChip">Open shipment queue</a>
              </article>
              <article className="panel queueCard">
                <p className="eyebrow">Overdue active</p>
                <h2>{analytics.backlog.overdueActiveCount}</h2>
                <p className="mutedCopy">Active work already outside SLA.</p>
                <a href={buildAdminHref({ filterQueue: "overdue" })} className="filterChip">Open overdue work</a>
              </article>
              <article className="panel queueCard">
                <p className="eyebrow">Unowned active</p>
                <h2>{analytics.backlog.unownedActiveCount}</h2>
                <p className="mutedCopy">Needs claim or rebalance.</p>
                <a href={buildAdminHref({ filterQueue: "unowned" })} className="filterChip">Open unowned work</a>
              </article>
              <article className="panel queueCard">
                <p className="eyebrow">Awaiting external</p>
                <h2>{analytics.backlog.watchAwaitingExternalCount}</h2>
                <p className="mutedCopy">Watch-queue work still waiting on outside follow-up.</p>
                <a href={buildAdminHref({ filterQueue: "awaiting_external" })} className="filterChip">Open watch queue</a>
              </article>
            </div>
            <div className="dashboardGrid">
              <article className="panel queueCard">
                <p className="eyebrow">Oldest blocked</p>
                <div className="timeline">
                  {analytics.backlog.oldestBlocked.length > 0 ? analytics.backlog.oldestBlocked.map((item) => (
                    <article className="timelineItem" key={`blocked-${item.prescriptionId}`}>
                      <h2>{item.medicationName}</h2>
                      <p>{item.patientName} | owner {item.owner ?? "unassigned"}</p>
                      <p>
                        {item.workflowReason?.replaceAll("_", " ") ?? "none"} | age {formatAnalyticsAge(item.ageHours)} | {item.priority}
                      </p>
                      <a href={buildAdminHref({ filterPrescriptionId: item.prescriptionId })} className="filterChip">Open prescription</a>
                    </article>
                  )) : (
                    <article className="timelineItem">
                      <h2>No blocked backlog</h2>
                      <p>Blocked prescriptions will surface here when they need attention.</p>
                    </article>
                  )}
                </div>
              </article>
              <article className="panel queueCard">
                <p className="eyebrow">Oldest paused</p>
                <div className="timeline">
                  {analytics.backlog.oldestPaused.length > 0 ? analytics.backlog.oldestPaused.map((item) => (
                    <article className="timelineItem" key={`paused-${item.prescriptionId}`}>
                      <h2>{item.medicationName}</h2>
                      <p>{item.patientName} | owner {item.owner ?? "unassigned"}</p>
                      <p>
                        {item.workflowReason?.replaceAll("_", " ") ?? "none"} | age {formatAnalyticsAge(item.ageHours)} | {item.priority}
                      </p>
                      <a href={buildAdminHref({ filterPrescriptionId: item.prescriptionId })} className="filterChip">Open prescription</a>
                    </article>
                  )) : (
                    <article className="timelineItem">
                      <h2>No paused backlog</h2>
                      <p>Paused prescriptions will surface here when they require review.</p>
                    </article>
                  )}
                </div>
              </article>
              <article className="panel queueCard">
                <p className="eyebrow">Oldest shipment exceptions</p>
                <div className="timeline">
                  {analytics.backlog.oldestShipmentExceptions.length > 0 ? analytics.backlog.oldestShipmentExceptions.map((item) => (
                    <article className="timelineItem" key={`shipment-${item.prescriptionId}`}>
                      <h2>{item.medicationName}</h2>
                      <p>{item.patientName} | owner {item.owner ?? "unassigned"}</p>
                      <p>
                        {item.workflowState.replaceAll("_", " ")} | age {formatAnalyticsAge(item.ageHours)} | {item.priority}
                      </p>
                      <a href={buildAdminHref({ filterPrescriptionId: item.prescriptionId })} className="filterChip">Open prescription</a>
                    </article>
                  )) : (
                    <article className="timelineItem">
                      <h2>No shipment exception backlog</h2>
                      <p>Delivery recovery work will surface here when shipment issues are active.</p>
                    </article>
                  )}
                </div>
              </article>
            </div>
          </section>

          <section className="panel">
            <p className="eyebrow">Recovery Trends</p>
            <h2>Resolution velocity and top operational hotspots</h2>
            <div className="dashboardGrid">
              <article className="panel queueCard">
                <p className="eyebrow">Trend summary</p>
                <div className="timeline">
                  {analytics.trends.map((trend) => (
                    <article className="timelineItem" key={`trend-${trend.family}`}>
                      <h2>{trend.label}</h2>
                      <p>
                        health {trend.healthSignal} | net {formatSignedDelta(trend.netChangeLast7Days)} vs prev {formatSignedDelta(trend.netChangePrevious7Days)}
                      </p>
                      <p>
                        opened {trend.openedLast7Days} vs prev {trend.openedPrevious7Days} | resolved {trend.resolvedLast7Days} vs prev {trend.resolvedPrevious7Days} | outreach {trend.outreachAttemptsLast7Days} | escalated {trend.escalatedLast7Days}
                      </p>
                      <p className="mutedCopy">
                        {trend.points.map((point) => `${point.date.slice(5)} ${point.opened}/${point.resolved}/${point.outreachAttempts}/${point.escalated}`).join(" | ")}
                      </p>
                    </article>
                  ))}
                </div>
              </article>
              <article className="panel queueCard">
                <p className="eyebrow">Top exception hotspots</p>
                <div className="timeline">
                  {analytics.hotspots.exceptionReasons.map((hotspot) => (
                    <article className="timelineItem" key={`hotspot-${hotspot.family}-${hotspot.label}`}>
                      <h2>{hotspot.label}</h2>
                      <p>
                        {hotspot.family.replaceAll("_", " ")} | {hotspot.count} open prescriptions
                      </p>
                      <a href={buildAdminHref({ filterReason: hotspot.label.replaceAll(" ", "_") })} className="filterChip">Drill into queue</a>
                    </article>
                  ))}
                </div>
              </article>
              <article className="panel queueCard">
                <p className="eyebrow">Load hotspots</p>
                <div className="timeline">
                  {analytics.hotspots.pharmacists.length > 0 ? analytics.hotspots.pharmacists.map((hotspot) => (
                    <article className="timelineItem" key={`owner-${hotspot.owner}`}>
                      <h2>{hotspot.owner}</h2>
                      <p>
                        active {hotspot.activeCount} | blocked {hotspot.blockedCount} | overdue {hotspot.overdueCount} | patient replies {hotspot.patientReplyCount}
                      </p>
                      <a href={buildAdminHref({ filterOwner: hotspot.owner })} className="filterChip">View owner load</a>
                    </article>
                  )) : (
                    <article className="timelineItem">
                      <h2>No load hotspots yet</h2>
                      <p>Owner concentration will appear here once active work is distributed.</p>
                    </article>
                  )}
                </div>
              </article>
            </div>
          </section>
        </>
      ) : null}

      <section className="panel">
        <p className="eyebrow">Admin Inbox</p>
        <h2>Escalations and reply alerts</h2>
        <form action={runEscalationSweep} className="queueForm">
          <button type="submit">Run outreach and escalation sweep</button>
        </form>
        <div className="timeline">
          {escalationNotifications.length > 0 ? (
            escalationNotifications.map((notification) => (
              <article className="timelineItem handoffAlertItem" key={`escalation-${notification.id}`}>
                <h2>{notification.relatedPrescriptionId ?? "Prescription escalation"}</h2>
                <p className="handoffNote">{notification.message}</p>
                <p>
                  channel: {notification.channel} | recipient: {notification.recipientAddress}
                </p>
                <p className="mutedCopy">
                  delivered: {notification.deliveredAt ? new Date(notification.deliveredAt).toLocaleString() : "pending"} | created{" "}
                  {new Date(notification.createdAt).toLocaleString()}
                </p>
              </article>
            ))
          ) : (
            <article className="timelineItem">
              <h2>No admin alerts yet</h2>
              <p>Blocked workflow transitions plus patient and provider replies will generate automatic admin notifications here.</p>
            </article>
          )}
        </div>
      </section>

      <section className="panel" id="operations-queue">
        <p className="eyebrow">Operations Queue</p>
        <h2>Blocked, overdue, and rebalancing actions</h2>
        {hasAdminQueueFilter ? (
          <div className="filterRow">
            {adminQueueFilter.filterReason ? <span className="filterChip">reason {adminQueueFilter.filterReason.replaceAll("_", " ")}</span> : null}
            {adminQueueFilter.filterOwner ? <span className="filterChip">owner {adminQueueFilter.filterOwner}</span> : null}
            {adminQueueFilter.filterWorkflowState ? (
              <span className="filterChip">workflow {adminQueueFilter.filterWorkflowState.replaceAll("_", " ")}</span>
            ) : null}
            {adminQueueFilter.filterQueue ? <span className="filterChip">queue {adminQueueFilter.filterQueue.replaceAll("_", " ")}</span> : null}
            {adminQueueFilter.filterPrescriptionId ? <span className="filterChip">rx {adminQueueFilter.filterPrescriptionId}</span> : null}
            <a href="/admin#operations-queue" className="filterChip">Clear filters</a>
          </div>
        ) : null}
        <div className="timeline">
          {operationsQueue.length > 0 ? (
            operationsQueue.map((item) => (
                <article
                  className={`timelineItem${item.worklist.providerResponseNeedsReview ? " unreadAlertItem" : ""}`}
                  key={item.prescription.id}
                >
                  <div className="worklistBadgeRow">
                    <span className={`priorityPill priority-${item.worklist.priority}`}>{formatStatusLabel(item.worklist.priority)}</span>
                    <span className={`agingPill aging-${item.worklist.agingBucket}`}>{formatStatusLabel(item.worklist.agingBucket)}</span>
                    <span className={`executionPill execution-${item.worklist.executionBucket}`}>{formatWorklistLabel(item)}</span>
                    <div className="statusBadge">{formatStatusLabel(item.prescription.status)}</div>
                  </div>
                  <h2>{item.prescription.id}</h2>
                  <p>
                    {item.patient.firstName} {item.patient.lastName} | {item.prescription.medicationName}
                  </p>
                  <p className="mutedCopy">{buildPrescriptionSourceSummary(item)}</p>
                  <p className="mutedCopy">
                    received{" "}
                    {new Date(item.prescription.sourceMetadata?.receivedAt ?? item.prescription.createdAt).toLocaleString()}
                    {item.prescription.sourceMetadata?.receivedBy
                      ? ` | accepted by ${item.prescription.sourceMetadata.receivedBy}`
                      : ""}
                  </p>
                  {buildProviderContactSummary(item) ? (
                    <p className="mutedCopy">provider contact: {buildProviderContactSummary(item)}</p>
                  ) : null}
                  <p className="mutedCopy">
                    owner: {item.prescription.assignedPharmacistUsername ?? "unassigned"} | stage age{" "}
                    {formatQueueAge(item.worklist.currentStageStartedAt)} | workflow{" "}
                    {formatStatusLabel(item.prescription.workflowState)}
                    {item.insuranceIssueSubtype || item.prescription.insuranceIssueSubtype
                      ? ` | insurance subtype ${formatInsuranceSubtype(item.insuranceIssueSubtype ?? item.prescription.insuranceIssueSubtype)}`
                      : ""}
                    {item.prescriberIssueSubtype || item.prescription.prescriberIssueSubtype
                      ? ` | prescriber subtype ${formatPrescriberSubtype(item.prescriberIssueSubtype ?? item.prescription.prescriberIssueSubtype)}`
                      : ""}
                    {item.inventoryIssueSubtype || item.prescription.inventoryIssueSubtype
                      ? ` | inventory subtype ${formatInventorySubtype(item.inventoryIssueSubtype ?? item.prescription.inventoryIssueSubtype)}`
                      : ""}
                  </p>
                  {settingsView ? <p className="mutedCopy">effective timing: {formatEffectiveQueuePolicy(settingsView, item)}</p> : null}
                  <p className="mutedCopy">{item.worklist.reasons.join(" | ")}</p>
                  {item.patientResponseFollowUp ? (
                    <p className="mutedCopy">
                      patient outreach: {item.patientResponseFollowUp.reminderCount} reminder{item.patientResponseFollowUp.reminderCount === 1 ? "" : "s"}
                      {item.patientResponseFollowUp.nextReminderAt
                        ? ` | next ${new Date(item.patientResponseFollowUp.nextReminderAt).toLocaleString()}`
                        : ""}
                      {item.patientResponseFollowUp.escalatedAt
                        ? ` | escalated ${new Date(item.patientResponseFollowUp.escalatedAt).toLocaleString()}`
                        : ""}
                    </p>
                  ) : null}
                  {item.latestProviderResponse ? (
                    <div className="handoffPanel">
                      <p className="eyebrow">Latest provider reply</p>
                      <p className="handoffNote">{item.latestProviderResponse.message}</p>
                      <p className="mutedCopy">
                        received {new Date(item.latestProviderResponse.respondedAt).toLocaleString()} via{" "}
                        {formatSourceChannel(item.latestProviderResponse.responseChannel)}
                        {item.worklist.providerResponseNeedsReview ? " | ready for pharmacist follow-up" : ""}
                      </p>
                      <p className="mutedCopy">from {item.latestProviderResponse.recipientAddress}</p>
                      {buildProviderReplyReviewSummary(item) ? (
                        <p className="mutedCopy">{buildProviderReplyReviewSummary(item)}</p>
                      ) : null}
                      {item.worklist.providerResponseNeedsReview ? (
                        <form action={reviewControlTowerProviderReply} className="queueForm">
                          <input type="hidden" name="prescriptionId" value={item.prescription.id} />
                          <input type="hidden" name="providerReplyMessage" value={item.latestProviderResponse.message} />
                          <input
                            type="hidden"
                            name="prescriberIssueSubtype"
                            value={item.prescriberIssueSubtype ?? item.prescription.prescriberIssueSubtype ?? ""}
                          />
                          <button type="submit" className="secondary">Mark provider reply reviewed</button>
                        </form>
                      ) : null}
                    </div>
                  ) : null}
                  {item.outreachResolution ?? item.prescription.outreachResolution ? (
                    <p className="mutedCopy">
                      outreach outcome: {formatOutreachResolution(item.outreachResolution?.resolution ?? item.prescription.outreachResolution)} | resolved{" "}
                      {new Date(item.outreachResolution?.resolvedAt ?? item.prescription.outreachResolvedAt ?? item.prescription.createdAt).toLocaleString()} by{" "}
                      {item.outreachResolution?.resolvedBy ?? item.prescription.outreachResolvedBy ?? "team"}
                    </p>
                  ) : null}
                  {item.insuranceResolution ?? item.prescription.insuranceResolution ? (
                    <p className="mutedCopy">
                      coverage outcome:{" "}
                      {formatInsuranceResolution(item.insuranceResolution?.resolution ?? item.prescription.insuranceResolution)} | resolved{" "}
                      {new Date(
                        item.insuranceResolution?.resolvedAt ?? item.prescription.insuranceResolvedAt ?? item.prescription.createdAt
                      ).toLocaleString()}{" "}
                      by {item.insuranceResolution?.resolvedBy ?? item.prescription.insuranceResolvedBy ?? "team"}
                    </p>
                  ) : null}
                  {item.prescription.sourceMetadata?.prescriber ||
                  item.prescription.workflowStateReason === "provider_question" ||
                  item.prescriberIssueSubtype ||
                  item.prescription.prescriberIssueSubtype ||
                  item.prescriberResolution ||
                  item.prescription.prescriberResolution ||
                  item.latestProviderResponse ||
                  (item.recentPrescriberOutreachAttempts?.length ?? 0) > 0 ? (
                    <div className="handoffPanel">
                      <p className="eyebrow">Provider coordination</p>
                      {buildProviderCoordinationStatus(item) ? (
                        <p className="handoffNote">{buildProviderCoordinationStatus(item)}</p>
                      ) : null}
                      <p className="mutedCopy">
                        prescriber subtype:{" "}
                        {formatPrescriberSubtype(item.prescriberIssueSubtype ?? item.prescription.prescriberIssueSubtype)}
                      </p>
                      {buildLatestPrescriberOutreachSummary(item) ? (
                        <p className="mutedCopy">latest outreach: {buildLatestPrescriberOutreachSummary(item)}</p>
                      ) : null}
                      {item.recentPrescriberOutreachAttempts?.[0]?.note ? (
                        <p className="mutedCopy">{item.recentPrescriberOutreachAttempts[0].note}</p>
                      ) : null}
                      {item.latestProviderResponse ? (
                        <p className="mutedCopy">
                          latest provider reply: {new Date(item.latestProviderResponse.respondedAt).toLocaleString()} |{" "}
                          {item.latestProviderResponse.recipientAddress}
                        </p>
                      ) : null}
                      {item.providerLifecycle ? (
                        <div className="timeline">
                          {item.providerLifecycle.intakeSentAt ? (
                            <article className="timelineItem">
                              <h2>Link sent</h2>
                              <p>
                                {new Date(item.providerLifecycle.intakeSentAt).toLocaleString()}
                                {item.providerLifecycle.intakeSourceChannel
                                  ? ` | ${formatSourceChannel(item.providerLifecycle.intakeSourceChannel)}`
                                  : ""}
                              </p>
                            </article>
                          ) : null}
                          {item.providerLifecycle.clarificationRequestedAt ? (
                            <article className="timelineItem">
                              <h2>Question sent</h2>
                              <p>
                                {new Date(item.providerLifecycle.clarificationRequestedAt).toLocaleString()}
                                {item.providerLifecycle.clarificationRequestedBy
                                  ? ` | ${item.providerLifecycle.clarificationRequestedBy}`
                                  : ""}
                              </p>
                            </article>
                          ) : null}
                          {item.providerLifecycle.latestReplyReceivedAt ? (
                            <article className="timelineItem">
                              <h2>Provider replied</h2>
                              <p>
                                {new Date(item.providerLifecycle.latestReplyReceivedAt).toLocaleString()}
                                {item.providerLifecycle.latestReplyChannel
                                  ? ` | ${formatSourceChannel(item.providerLifecycle.latestReplyChannel)}`
                                  : ""}
                              </p>
                            </article>
                          ) : null}
                          {item.providerLifecycle.latestReviewResolvedAt ? (
                            <article className="timelineItem">
                              <h2>Reply reviewed</h2>
                              <p>
                                {new Date(item.providerLifecycle.latestReviewResolvedAt).toLocaleString()}
                                {item.providerLifecycle.latestReviewResolvedBy
                                  ? ` | ${item.providerLifecycle.latestReviewResolvedBy}`
                                  : ""}
                                {item.providerLifecycle.latestReviewOutcome
                                  ? ` | ${formatPrescriberResolution(item.providerLifecycle.latestReviewOutcome)}`
                                  : ""}
                              </p>
                            </article>
                          ) : null}
                          <article className="timelineItem">
                            <h2>Current next step</h2>
                            <p>{buildProviderNextStepLabel(item)}</p>
                          </article>
                        </div>
                      ) : null}
                      {buildProviderCoordinationNote(item) ? (
                        <p className="mutedCopy">{buildProviderCoordinationNote(item)}</p>
                      ) : null}
                    </div>
                  ) : null}
                  {item.prescriberResolution ?? item.prescription.prescriberResolution ? (
                    <p className="mutedCopy">
                      prescriber outcome:{" "}
                      {formatPrescriberResolution(item.prescriberResolution?.resolution ?? item.prescription.prescriberResolution)} | resolved{" "}
                      {new Date(
                        item.prescriberResolution?.resolvedAt ?? item.prescription.prescriberResolvedAt ?? item.prescription.createdAt
                      ).toLocaleString()}{" "}
                      by {item.prescriberResolution?.resolvedBy ?? item.prescription.prescriberResolvedBy ?? "team"}
                    </p>
                  ) : null}
                  {(item.recentPrescriberOutreachAttempts?.length ?? 0) > 0 ? (
                    <div className="timeline">
                      {item.recentPrescriberOutreachAttempts?.map((attempt) => (
                        <article className="timelineItem" key={`${item.prescription.id}-${attempt.attemptedAt}-${attempt.channel}-prescriber`}>
                          <p>
                            prescriber outreach: {attempt.channel} | {new Date(attempt.attemptedAt).toLocaleString()} | {attempt.attemptedBy}
                          </p>
                          <p className="mutedCopy">{attempt.note}</p>
                        </article>
                      ))}
                    </div>
                  ) : null}
                  {item.inventoryResolution ?? item.prescription.inventoryResolution ? (
                    <p className="mutedCopy">
                      inventory outcome:{" "}
                      {formatInventoryResolution(item.inventoryResolution?.resolution ?? item.prescription.inventoryResolution)} | resolved{" "}
                      {new Date(
                        item.inventoryResolution?.resolvedAt ?? item.prescription.inventoryResolvedAt ?? item.prescription.createdAt
                      ).toLocaleString()}{" "}
                      by {item.inventoryResolution?.resolvedBy ?? item.prescription.inventoryResolvedBy ?? "team"}
                    </p>
                  ) : null}
                  {item.schedulingFulfillmentResolution ?? item.prescription.schedulingFulfillmentResolution ? (
                    <p className="mutedCopy">
                      scheduling outcome:{" "}
                      {formatSchedulingFulfillmentResolution(
                        item.schedulingFulfillmentResolution?.resolution ?? item.prescription.schedulingFulfillmentResolution
                      )}{" "}
                      | resolved{" "}
                      {new Date(
                        item.schedulingFulfillmentResolution?.resolvedAt ??
                          item.prescription.schedulingFulfillmentResolvedAt ??
                          item.prescription.createdAt
                      ).toLocaleString()}{" "}
                      by {item.schedulingFulfillmentResolution?.resolvedBy ?? item.prescription.schedulingFulfillmentResolvedBy ?? "team"}
                    </p>
                  ) : null}
                  {item.shipmentResolution ?? item.prescription.shipmentResolution ? (
                    <p className="mutedCopy">
                      shipment outcome: {formatShipmentResolution(item.shipmentResolution?.resolution ?? item.prescription.shipmentResolution)} | resolved{" "}
                      {new Date(item.shipmentResolution?.resolvedAt ?? item.prescription.shipmentResolvedAt ?? item.prescription.createdAt).toLocaleString()} by{" "}
                      {item.shipmentResolution?.resolvedBy ?? item.prescription.shipmentResolvedBy ?? "team"}
                    </p>
                  ) : null}
                  {(item.recentSupplierOutreachAttempts?.length ?? 0) > 0 ? (
                    <div className="timeline">
                      {item.recentSupplierOutreachAttempts?.map((attempt) => (
                        <article className="timelineItem" key={`${item.prescription.id}-${attempt.attemptedAt}-${attempt.channel}-supplier`}>
                          <p>
                            supplier outreach: {attempt.channel} | {new Date(attempt.attemptedAt).toLocaleString()} | {attempt.attemptedBy}
                          </p>
                          <p className="mutedCopy">{attempt.note}</p>
                        </article>
                      ))}
                    </div>
                  ) : null}
                  {(item.recentSchedulingOutreachAttempts?.length ?? 0) > 0 ? (
                    <div className="timeline">
                      {item.recentSchedulingOutreachAttempts?.map((attempt) => (
                        <article className="timelineItem" key={`${item.prescription.id}-${attempt.attemptedAt}-${attempt.channel}-scheduling`}>
                          <p>
                            scheduling outreach: {attempt.channel} | {new Date(attempt.attemptedAt).toLocaleString()} | {attempt.attemptedBy}
                          </p>
                          <p className="mutedCopy">{attempt.note}</p>
                        </article>
                      ))}
                    </div>
                  ) : null}
                  {(item.recentCarrierOutreachAttempts?.length ?? 0) > 0 ? (
                    <div className="timeline">
                      {item.recentCarrierOutreachAttempts?.map((attempt) => (
                        <article className="timelineItem" key={`${item.prescription.id}-${attempt.attemptedAt}-${attempt.channel}-carrier`}>
                          <p>
                            carrier outreach: {attempt.channel} | {new Date(attempt.attemptedAt).toLocaleString()} | {attempt.attemptedBy}
                          </p>
                          <p className="mutedCopy">{attempt.note}</p>
                        </article>
                      ))}
                    </div>
                  ) : null}
                  {(item.recentPayerOutreachAttempts?.length ?? 0) > 0 ? (
                    <div className="timeline">
                      {item.recentPayerOutreachAttempts?.map((attempt) => (
                        <article className="timelineItem" key={`${item.prescription.id}-${attempt.attemptedAt}-${attempt.channel}-payer`}>
                          <p>
                            payer outreach: {attempt.channel} | {new Date(attempt.attemptedAt).toLocaleString()} | {attempt.attemptedBy}
                          </p>
                          <p className="mutedCopy">{attempt.note}</p>
                        </article>
                      ))}
                    </div>
                  ) : null}
                  {(item.recentOutreachAttempts?.length ?? 0) > 0 ? (
                    <div className="timeline">
                      {item.recentOutreachAttempts?.map((attempt) => (
                        <article className="timelineItem" key={`${item.prescription.id}-${attempt.attemptedAt}-${attempt.channel}`}>
                          <p>
                            outreach: {attempt.channel} | {new Date(attempt.attemptedAt).toLocaleString()} | {attempt.attemptedBy}
                          </p>
                          <p className="mutedCopy">{attempt.note}</p>
                        </article>
                      ))}
                    </div>
                  ) : null}
                  {item.prescription.workflowStateNote ? <p className="handoffNote">{item.prescription.workflowStateNote}</p> : null}
                  {(item.prescription.workflowStateReason === "patient_response" || item.patientResponseFollowUp) ? (
                    <>
                      <form action={logControlTowerOutreachAttempt} className="queueForm">
                        <input type="hidden" name="prescriptionId" value={item.prescription.id} />
                        <label>
                          Outreach channel
                          <select name="channel" defaultValue="phone">
                            {outreachChannelOptions.map((channel) => (
                              <option key={`${item.prescription.id}-admin-${channel}`} value={channel}>
                                {channel}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Attempt note
                          <textarea name="note" rows={2} placeholder="Describe the call, text, email, or portal follow-up." />
                        </label>
                        <button type="submit" className="secondary">Log outreach attempt</button>
                      </form>
                      <form action={resolveControlTowerOutreach} className="queueForm">
                        <input type="hidden" name="prescriptionId" value={item.prescription.id} />
                        <label>
                          Outreach outcome
                          <select name="resolution" defaultValue="closed_alternate_channel">
                            {outreachResolutionOptions.map((option) => (
                              <option key={`${item.prescription.id}-admin-resolution-${option.value}`} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Resolution channel
                          <select name="channel" defaultValue="phone">
                            {outreachChannelOptions.map((channel) => (
                              <option key={`${item.prescription.id}-admin-resolution-channel-${channel}`} value={channel}>
                                {channel}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Resolution note
                          <textarea name="note" rows={2} placeholder="Describe how the outreach loop was concluded." />
                        </label>
                        <button type="submit" className="secondary">Save outreach outcome</button>
                      </form>
                    </>
                  ) : null}
                  {item.prescription.workflowStateReason === "insurance_issue" ||
                  item.insuranceIssueSubtype ||
                  item.prescription.insuranceIssueSubtype ||
                  item.insuranceResolution ? (
                    <>
                      <form action={logControlTowerPayerOutreachAttempt} className="queueForm">
                        <input type="hidden" name="prescriptionId" value={item.prescription.id} />
                        <label>
                          Insurance subtype
                          <select
                            name="insuranceIssueSubtype"
                            defaultValue={item.insuranceIssueSubtype ?? item.prescription.insuranceIssueSubtype ?? "prior_authorization"}
                          >
                            {insuranceIssueSubtypeOptions.map((option) => (
                              <option key={`${item.prescription.id}-admin-insurance-${option.value}`} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Payer channel
                          <select name="channel" defaultValue="phone">
                            {payerOutreachChannelOptions.map((channel) => (
                              <option key={`${item.prescription.id}-admin-payer-${channel}`} value={channel}>
                                {channel}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Payer note
                          <textarea name="note" rows={2} placeholder="Describe the payer call, fax, portal message, or appeal step." />
                        </label>
                        <button type="submit" className="secondary">Log payer outreach</button>
                      </form>
                      <form action={resolveControlTowerInsurance} className="queueForm">
                        <input type="hidden" name="prescriptionId" value={item.prescription.id} />
                        <label>
                          Insurance subtype
                          <select
                            name="insuranceIssueSubtype"
                            defaultValue={item.insuranceIssueSubtype ?? item.prescription.insuranceIssueSubtype ?? "prior_authorization"}
                          >
                            {insuranceIssueSubtypeOptions.map((option) => (
                              <option key={`${item.prescription.id}-admin-insurance-resolution-${option.value}`} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Coverage outcome
                          <select name="resolution" defaultValue="approved_by_payer">
                            {insuranceResolutionOptions.map((option) => (
                              <option key={`${item.prescription.id}-admin-coverage-${option.value}`} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Resolution channel
                          <select name="channel" defaultValue="portal">
                            {payerOutreachChannelOptions.map((channel) => (
                              <option key={`${item.prescription.id}-admin-coverage-channel-${channel}`} value={channel}>
                                {channel}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Coverage note
                          <textarea name="note" rows={2} placeholder="Describe the payer determination and next operational step." />
                        </label>
                        <button type="submit" className="secondary">Save coverage outcome</button>
                      </form>
                    </>
                  ) : null}
                  {item.prescription.workflowStateReason === "provider_question" ||
                  item.prescriberIssueSubtype ||
                  item.prescription.prescriberIssueSubtype ||
                  item.prescriberResolution ? (
                    <>
                      <form action={logControlTowerPrescriberOutreachAttempt} className="queueForm">
                        <input type="hidden" name="prescriptionId" value={item.prescription.id} />
                        <label>
                          Prescriber subtype
                          <select
                            name="prescriberIssueSubtype"
                            defaultValue={item.prescriberIssueSubtype ?? item.prescription.prescriberIssueSubtype ?? "clarification_needed"}
                          >
                            {prescriberIssueSubtypeOptions.map((option) => (
                              <option key={`${item.prescription.id}-admin-prescriber-${option.value}`} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Prescriber channel
                          <select name="channel" defaultValue="fax">
                            {prescriberOutreachChannelOptions.map((channel) => (
                              <option key={`${item.prescription.id}-admin-prescriber-channel-${channel}`} value={channel}>
                                {channel}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Prescriber note
                          <textarea name="note" rows={2} placeholder="Describe the prescriber call, fax, EHR message, or callback request." />
                        </label>
                        <button type="submit" className="secondary">Log prescriber outreach</button>
                      </form>
                      <form action={resolveControlTowerPrescriber} className="queueForm">
                        <input type="hidden" name="prescriptionId" value={item.prescription.id} />
                        <label>
                          Prescriber subtype
                          <select
                            name="prescriberIssueSubtype"
                            defaultValue={item.prescriberIssueSubtype ?? item.prescription.prescriberIssueSubtype ?? "clarification_needed"}
                          >
                            {prescriberIssueSubtypeOptions.map((option) => (
                              <option key={`${item.prescription.id}-admin-prescriber-resolution-${option.value}`} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Prescriber outcome
                          <select name="resolution" defaultValue="clarification_received">
                            {prescriberResolutionOptions.map((option) => (
                              <option key={`${item.prescription.id}-admin-prescriber-outcome-${option.value}`} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Resolution channel
                          <select name="channel" defaultValue="fax">
                            {prescriberOutreachChannelOptions.map((channel) => (
                              <option key={`${item.prescription.id}-admin-prescriber-resolution-channel-${channel}`} value={channel}>
                                {channel}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Prescriber resolution note
                          <textarea name="note" rows={2} placeholder="Describe the prescriber decision and next operational step." />
                        </label>
                        <button type="submit" className="secondary">Save prescriber outcome</button>
                      </form>
                    </>
                  ) : null}
                  {item.prescription.workflowStateReason === "inventory_shortage" ||
                  item.inventoryIssueSubtype ||
                  item.prescription.inventoryIssueSubtype ||
                  item.inventoryResolution ? (
                    <>
                      <form action={logControlTowerSupplierOutreachAttempt} className="queueForm">
                        <input type="hidden" name="prescriptionId" value={item.prescription.id} />
                        <label>
                          Inventory subtype
                          <select
                            name="inventoryIssueSubtype"
                            defaultValue={item.inventoryIssueSubtype ?? item.prescription.inventoryIssueSubtype ?? "manufacturer_backorder"}
                          >
                            {inventoryIssueSubtypeOptions.map((option) => (
                              <option key={`${item.prescription.id}-admin-inventory-${option.value}`} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Supplier channel
                          <select name="channel" defaultValue="portal">
                            {supplierOutreachChannelOptions.map((channel) => (
                              <option key={`${item.prescription.id}-admin-supplier-${channel}`} value={channel}>
                                {channel}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Supplier note
                          <textarea name="note" rows={2} placeholder="Describe the wholesaler, supplier, or inventory-system follow-up." />
                        </label>
                        <button type="submit" className="secondary">Log supplier outreach</button>
                      </form>
                      <form action={resolveControlTowerInventory} className="queueForm">
                        <input type="hidden" name="prescriptionId" value={item.prescription.id} />
                        <label>
                          Inventory subtype
                          <select
                            name="inventoryIssueSubtype"
                            defaultValue={item.inventoryIssueSubtype ?? item.prescription.inventoryIssueSubtype ?? "manufacturer_backorder"}
                          >
                            {inventoryIssueSubtypeOptions.map((option) => (
                              <option key={`${item.prescription.id}-admin-inventory-resolution-${option.value}`} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Inventory outcome
                          <select name="resolution" defaultValue="stock_confirmed">
                            {inventoryResolutionOptions.map((option) => (
                              <option key={`${item.prescription.id}-admin-inventory-outcome-${option.value}`} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Resolution channel
                          <select name="channel" defaultValue="portal">
                            {supplierOutreachChannelOptions.map((channel) => (
                              <option key={`${item.prescription.id}-admin-inventory-resolution-channel-${channel}`} value={channel}>
                                {channel}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Inventory resolution note
                          <textarea name="note" rows={2} placeholder="Describe the stock outcome and next operational step." />
                        </label>
                        <button type="submit" className="secondary">Save inventory outcome</button>
                      </form>
                    </>
                  ) : null}
                  {item.prescription.workflowStateReason === "fulfillment_delay" ||
                  item.schedulingFulfillmentIssueSubtype ||
                  item.prescription.schedulingFulfillmentIssueSubtype ||
                  item.schedulingFulfillmentResolution ? (
                    <>
                      <form action={logControlTowerSchedulingOutreachAttempt} className="queueForm">
                        <input type="hidden" name="prescriptionId" value={item.prescription.id} />
                        <label>
                          Scheduling subtype
                          <select
                            name="schedulingFulfillmentIssueSubtype"
                            defaultValue={
                              item.schedulingFulfillmentIssueSubtype ??
                              item.prescription.schedulingFulfillmentIssueSubtype ??
                              "delivery_window_coordination"
                            }
                          >
                            {schedulingFulfillmentIssueSubtypeOptions.map((option) => (
                              <option key={`${item.prescription.id}-admin-scheduling-${option.value}`} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Outreach channel
                          <select name="channel" defaultValue="courier">
                            {schedulingOutreachChannelOptions.map((channel) => (
                              <option key={`${item.prescription.id}-admin-scheduling-channel-${channel}`} value={channel}>
                                {channel}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Scheduling note
                          <textarea name="note" rows={2} placeholder="Describe the courier or patient scheduling follow-up." />
                        </label>
                        <button type="submit" className="secondary">Log scheduling outreach</button>
                      </form>
                      <form action={resolveControlTowerScheduling} className="queueForm">
                        <input type="hidden" name="prescriptionId" value={item.prescription.id} />
                        <label>
                          Scheduling subtype
                          <select
                            name="schedulingFulfillmentIssueSubtype"
                            defaultValue={
                              item.schedulingFulfillmentIssueSubtype ??
                              item.prescription.schedulingFulfillmentIssueSubtype ??
                              "delivery_window_coordination"
                            }
                          >
                            {schedulingFulfillmentIssueSubtypeOptions.map((option) => (
                              <option key={`${item.prescription.id}-admin-scheduling-resolution-${option.value}`} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Scheduling outcome
                          <select name="resolution" defaultValue="delivery_scheduled">
                            {schedulingFulfillmentResolutionOptions.map((option) => (
                              <option key={`${item.prescription.id}-admin-scheduling-outcome-${option.value}`} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Resolution channel
                          <select name="channel" defaultValue="courier">
                            {schedulingOutreachChannelOptions.map((channel) => (
                              <option key={`${item.prescription.id}-admin-scheduling-resolution-channel-${channel}`} value={channel}>
                                {channel}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Scheduling resolution note
                          <textarea name="note" rows={2} placeholder="Describe the confirmed scheduling outcome and next step." />
                        </label>
                        <button type="submit" className="secondary">Save scheduling outcome</button>
                      </form>
                    </>
                  ) : null}
                  {item.prescription.workflowStateReason === "shipment_exception" ||
                  item.shipmentIssueSubtype ||
                  item.prescription.shipmentIssueSubtype ||
                  item.shipmentResolution ? (
                    <>
                      <form action={logControlTowerCarrierOutreachAttempt} className="queueForm">
                        <input type="hidden" name="prescriptionId" value={item.prescription.id} />
                        <label>
                          Shipment subtype
                          <select
                            name="shipmentIssueSubtype"
                            defaultValue={item.shipmentIssueSubtype ?? item.prescription.shipmentIssueSubtype ?? "carrier_scan_missing"}
                          >
                            {shipmentIssueSubtypeOptions.map((option) => (
                              <option key={`${item.prescription.id}-admin-shipment-${option.value}`} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Carrier channel
                          <select name="channel" defaultValue="carrier_portal">
                            {carrierOutreachChannelOptions.map((channel) => (
                              <option key={`${item.prescription.id}-admin-carrier-${channel}`} value={channel}>
                                {channel}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Carrier note
                          <textarea name="note" rows={2} placeholder="Describe the carrier escalation, failed delivery recovery, or patient follow-up." />
                        </label>
                        <button type="submit" className="secondary">Log carrier outreach</button>
                      </form>
                      <form action={resolveControlTowerShipment} className="queueForm">
                        <input type="hidden" name="prescriptionId" value={item.prescription.id} />
                        <label>
                          Shipment subtype
                          <select
                            name="shipmentIssueSubtype"
                            defaultValue={item.shipmentIssueSubtype ?? item.prescription.shipmentIssueSubtype ?? "carrier_scan_missing"}
                          >
                            {shipmentIssueSubtypeOptions.map((option) => (
                              <option key={`${item.prescription.id}-admin-shipment-resolution-${option.value}`} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Shipment outcome
                          <select name="resolution" defaultValue="tracking_restored">
                            {shipmentResolutionOptions.map((option) => (
                              <option key={`${item.prescription.id}-admin-shipment-outcome-${option.value}`} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Resolution channel
                          <select name="channel" defaultValue="carrier_portal">
                            {carrierOutreachChannelOptions.map((channel) => (
                              <option key={`${item.prescription.id}-admin-shipment-channel-${channel}`} value={channel}>
                                {channel}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Shipment resolution note
                          <textarea name="note" rows={2} placeholder="Describe the delivery recovery outcome and what ops should do next." />
                        </label>
                        <button type="submit" className="secondary">Save shipment outcome</button>
                      </form>
                    </>
                  ) : null}
                  <form action={reassignControlTowerPrescription} className="queueForm">
                    <input type="hidden" name="prescriptionId" value={item.prescription.id} />
                    <label>
                      Reassign owner
                      <select name="assignedPharmacistUsername" defaultValue={item.prescription.assignedPharmacistUsername ?? ""}>
                        <option value="">Unassigned</option>
                        {pharmacists.map((pharmacist) => (
                          <option key={`${item.prescription.id}-${pharmacist.username}`} value={pharmacist.username}>
                            {pharmacist.displayName}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Handoff note
                      <textarea
                        name="note"
                        rows={2}
                        placeholder="Required when handing claimed work to another pharmacist."
                      />
                    </label>
                    <button type="submit">Save owner</button>
                  </form>
                  <form action={setControlTowerWorkflow} className="queueForm">
                    <input type="hidden" name="prescriptionId" value={item.prescription.id} />
                    <label>
                      Workflow state
                      <select name="workflowState" defaultValue={item.prescription.workflowState}>
                        <option value="pending">pending</option>
                        <option value="in_progress">in progress</option>
                        <option value="paused">paused</option>
                        <option value="blocked">blocked</option>
                      </select>
                    </label>
                    <label>
                      Workflow reason
                      <select name="reason" defaultValue={item.prescription.workflowStateReason ?? ""}>
                        <option value="">Select a reason</option>
                        {workflowReasonOptions.map((option) => (
                          <option key={`${item.prescription.id}-${option.value}`} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Shipment subtype
                      <select name="shipmentIssueSubtype" defaultValue={item.shipmentIssueSubtype ?? item.prescription.shipmentIssueSubtype ?? ""}>
                        <option value="">Select a subtype</option>
                        {shipmentIssueSubtypeOptions.map((option) => (
                          <option key={`${item.prescription.id}-workflow-shipment-${option.value}`} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Insurance subtype
                      <select name="insuranceIssueSubtype" defaultValue={item.prescription.insuranceIssueSubtype ?? ""}>
                        <option value="">Select a subtype</option>
                        {insuranceIssueSubtypeOptions.map((option) => (
                          <option key={`${item.prescription.id}-workflow-insurance-${option.value}`} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Prescriber subtype
                      <select name="prescriberIssueSubtype" defaultValue={item.prescription.prescriberIssueSubtype ?? ""}>
                        <option value="">Select a subtype</option>
                        {prescriberIssueSubtypeOptions.map((option) => (
                          <option key={`${item.prescription.id}-workflow-prescriber-${option.value}`} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Inventory subtype
                      <select name="inventoryIssueSubtype" defaultValue={item.prescription.inventoryIssueSubtype ?? ""}>
                        <option value="">Select a subtype</option>
                        {inventoryIssueSubtypeOptions.map((option) => (
                          <option key={`${item.prescription.id}-workflow-inventory-${option.value}`} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Team note
                      <textarea
                        name="note"
                        rows={2}
                        defaultValue={item.prescription.workflowStateNote ?? ""}
                        placeholder="Required for paused or blocked states."
                      />
                    </label>
                    <label>
                      Snoozed until
                      <input
                        name="snoozedUntil"
                        type="datetime-local"
                        defaultValue={item.prescription.snoozedUntil ? item.prescription.snoozedUntil.slice(0, 16) : ""}
                      />
                    </label>
                    <button type="submit" className="secondary">Save workflow state</button>
                  </form>
                </article>
              ))
          ) : (
            <article className="timelineItem">
              <h2>{hasAdminQueueFilter ? "No prescriptions match this drill-down" : "No operational queue issues"}</h2>
              <p>
                {hasAdminQueueFilter
                  ? "Try clearing the filters or choose a different hotspot."
                  : "Blocked, overdue, or unowned prescriptions will appear here for control-tower action."}
              </p>
            </article>
          )}
        </div>
      </section>

      <section className="dashboardGrid">
        <article className="panel queueCard">
          <p className="eyebrow">Invite User</p>
          <h2>Create an invite instead of a bootstrap password</h2>
          <p className="mutedCopy">
            Use an email-format username if you want invite and reset links to go out through the email provider.
          </p>
          <form action={createAdminManagedUser} className="form">
            <label>
              Username
              <input name="username" type="text" placeholder="jane.pharmacist" />
            </label>
            <label>
              Display name
              <input name="displayName" type="text" placeholder="Jane Pharmacist" />
            </label>
            <label>
              Role
              <select name="role" defaultValue="pharmacist">
                <option value="pharmacist">pharmacist</option>
                <option value="admin">admin</option>
              </select>
            </label>
            <label>
              Access scope
              <select name="accessScope" defaultValue="assigned">
                <option value="assigned">assigned</option>
                <option value="all">all</option>
              </select>
            </label>
            <label>
              Assigned patient IDs
              <input name="assignedPatientIds" type="text" placeholder="patient_1, patient_2" />
            </label>
            <fieldset className="queueForm">
              <legend>Workflow permissions</legend>
              {workflowPermissions.map((permission) => (
                <label key={permission}>
                  <input
                    name="workflowPermissions"
                    type="checkbox"
                    value={permission}
                    defaultChecked={permission !== "users:manage"}
                  />
                  {permission}
                </label>
              ))}
            </fieldset>
            <button type="submit">Send invite setup</button>
          </form>
        </article>

        <article className="panel queueCard">
          <p className="eyebrow">Notifications</p>
          <h2>Generated from domain events with retries and webhook state</h2>
          <form action={retryNotificationDelivery} className="queueForm">
            <button type="submit">Retry due notifications</button>
          </form>
          <div className="timeline">
            {notifications.length > 0 ? (
              notifications.map((notification) => (
                <article className="timelineItem" key={notification.id}>
                  <h2>{notification.channel}</h2>
                  {isPatientFacingNotification(notification) ? (
                    <>
                      <p className="eyebrow">Patient-facing preview</p>
                      <p className="notesBlock">{notification.message}</p>
                      <p className="mutedCopy">
                        Patient timeline moment: {new Date(getPatientTimelineTimestamp(notification)).toLocaleString()}
                      </p>
                    </>
                  ) : (
                    <p>{notification.message}</p>
                  )}
                  <p>
                    recipient: {notification.recipientId} | address: {notification.recipientAddress}
                  </p>
                  <p>
                    provider: {notification.provider} | status: {notification.status} | event: {notification.eventId}
                  </p>
                  <p>
                    attempts: {notification.attemptCount}/{notification.maxAttempts}
                    {notification.providerMessageId ? ` | provider message: ${notification.providerMessageId}` : ""}
                  </p>
                  <p>
                    last attempt: {notification.lastAttemptAt ? new Date(notification.lastAttemptAt).toLocaleString() : "none"}
                    {" | "}
                    next retry: {notification.nextRetryAt ? new Date(notification.nextRetryAt).toLocaleString() : "none"}
                  </p>
                  <p>
                    delivered: {notification.deliveredAt ? new Date(notification.deliveredAt).toLocaleString() : "pending"}
                    {" | "}
                    webhook: {notification.lastWebhookAt ? new Date(notification.lastWebhookAt).toLocaleString() : "none"}
                  </p>
                  {notification.lastError ? <p>last error: {notification.lastError}</p> : null}
                  <p>{new Date(notification.createdAt).toLocaleString()}</p>
                  {canRetryNotification(notification) ? (
                    <form action={retryNotificationDelivery} className="queueForm">
                      <input type="hidden" name="notificationId" value={notification.id} />
                      <button type="submit">Retry this notification</button>
                    </form>
                  ) : null}
                </article>
              ))
            ) : (
              <article className="timelineItem">
                <h2>No notifications yet</h2>
                <p>Prescription lifecycle events will generate notifications here.</p>
              </article>
            )}
          </div>
        </article>
      </section>

      <section className="panel">
        <p className="eyebrow">Managed Users</p>
        <h2>Current internal accounts</h2>
        <div className="timeline">
          {users.map((user) => (
            <article className="timelineItem" key={user.id}>
              {(() => {
                const inviteNotification = getLatestAuthNotification(notifications, user.id, "user.invited");
                const resetNotification = getLatestAuthNotification(
                  notifications,
                  user.id,
                  "user.password_reset_requested"
                );
                const invitationAcceptedAudit = getLatestAdminAuthHistoryEntry(
                  auditLog,
                  user.id,
                  "user.invitation_accepted"
                );
                const passwordResetCompletedAudit = getLatestAdminAuthHistoryEntry(
                  auditLog,
                  user.id,
                  "user.password_reset_completed"
                );
                const invitationState = getTokenState(user.invitationExpiresAt);
                const passwordResetState = getTokenState(user.passwordResetExpiresAt);
                const canGeneratePasswordReset = user.status === "active" && Boolean(user.passwordConfiguredAt);
                const canRevokePasswordReset = Boolean(user.passwordResetTokenPreview);

                return (
                  <>
                    <h2>{user.displayName}</h2>
                    <p>
                      {user.username} | {user.role} | {user.status}
                    </p>
                    <p>
                      scope: {user.accessScope} | assigned patients: {user.assignedPatientIds.join(", ") || "none"}
                    </p>
                    <p>permissions: {user.workflowPermissions.join(", ") || "none"}</p>
                    <p>
                      invite token: {invitationState}
                      {user.invitationExpiresAt ? ` | expires ${new Date(user.invitationExpiresAt).toLocaleString()}` : ""}
                    </p>
                    <p>
                      invite delivery: {inviteNotification?.status ?? "not sent"}
                      {inviteNotification ? ` | provider ${inviteNotification.provider}` : ""}
                    </p>
                    <p>
                      invite accepted:{" "}
                      {invitationAcceptedAudit
                        ? new Date(invitationAcceptedAudit.createdAt).toLocaleString()
                        : "pending"}
                    </p>
                    {user.invitationTokenPreview ? (
                      <p>
                        invite link:{" "}
                        <a href={`/invite?token=${encodeURIComponent(user.invitationTokenPreview)}`}>
                          /invite?token={user.invitationTokenPreview}
                        </a>
                        {user.invitationExpiresAt
                          ? ` | expires ${new Date(user.invitationExpiresAt).toLocaleString()}`
                          : ""}
                      </p>
                    ) : null}
                    <p>
                      reset token: {passwordResetState}
                      {user.passwordResetExpiresAt ? ` | expires ${new Date(user.passwordResetExpiresAt).toLocaleString()}` : ""}
                    </p>
                    <p>
                      reset delivery: {resetNotification?.status ?? "not sent"}
                      {resetNotification ? ` | provider ${resetNotification.provider}` : ""}
                    </p>
                    <p>
                      reset completed:{" "}
                      {passwordResetCompletedAudit
                        ? new Date(passwordResetCompletedAudit.createdAt).toLocaleString()
                        : "none"}
                    </p>
                    {user.passwordResetTokenPreview ? (
                      <p>
                        reset link:{" "}
                        <a href={`/reset-password?token=${encodeURIComponent(user.passwordResetTokenPreview)}`}>
                          /reset-password?token={user.passwordResetTokenPreview}
                        </a>
                        {user.passwordResetExpiresAt
                          ? ` | expires ${new Date(user.passwordResetExpiresAt).toLocaleString()}`
                          : ""}
                      </p>
                    ) : null}
                    <form action={setManagedUserStatus} className="queueForm">
                      <input type="hidden" name="userId" value={user.id} />
                      <label>
                        Status
                        <select name="status" defaultValue={user.status}>
                          <option value="invited">invited</option>
                          <option value="active">active</option>
                          <option value="disabled">disabled</option>
                        </select>
                      </label>
                      <button type="submit">Save user status</button>
                    </form>
                    <form action={regenerateUserInvitation} className="queueForm">
                      <input type="hidden" name="userId" value={user.id} />
                      <button type="submit">Regenerate invite link</button>
                    </form>
                    <form action={revokeUserInvitation} className="queueForm">
                      <input type="hidden" name="userId" value={user.id} />
                      <button type="submit">Revoke invite link</button>
                    </form>
                    {canGeneratePasswordReset ? (
                      <form action={generateUserPasswordReset} className="queueForm">
                        <input type="hidden" name="userId" value={user.id} />
                        <input type="hidden" name="username" value={user.username} />
                        <button type="submit">Generate reset link</button>
                      </form>
                    ) : (
                      <p className="mutedCopy">Password reset links become available after the user sets an initial password.</p>
                    )}
                    {canRevokePasswordReset ? (
                      <form action={revokeUserPasswordReset} className="queueForm">
                        <input type="hidden" name="userId" value={user.id} />
                        <button type="submit">Revoke reset link</button>
                      </form>
                    ) : null}
                    <form action={setManagedUserAccess} className="queueForm">
                      <input type="hidden" name="userId" value={user.id} />
                      <label>
                        Access scope
                        <select name="accessScope" defaultValue={user.accessScope}>
                          <option value="assigned">assigned</option>
                          <option value="all">all</option>
                        </select>
                      </label>
                      <label>
                        Assigned patient IDs
                        <input
                          name="assignedPatientIds"
                          type="text"
                          defaultValue={user.assignedPatientIds.join(", ")}
                          placeholder="patient_1, patient_2"
                        />
                      </label>
                      <fieldset className="queueForm">
                        <legend>Workflow permissions</legend>
                        {workflowPermissions.map((permission) => (
                          <label key={`${user.id}-${permission}`}>
                            <input
                              name="workflowPermissions"
                              type="checkbox"
                              value={permission}
                              defaultChecked={user.workflowPermissions.includes(permission)}
                            />
                            {permission}
                          </label>
                        ))}
                      </fieldset>
                      <button type="submit">Save access scope</button>
                    </form>
                  </>
                );
              })()}
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}

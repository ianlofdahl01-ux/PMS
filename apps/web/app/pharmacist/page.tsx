import { cookies } from "next/headers";
import { appConfig } from "../../../../packages/config/src";
import { pharmacistCookieName, verifyPharmacistSessionToken } from "../../../../packages/config/src/auth";
import type {
  AuditLogEntry,
  DomainEvent,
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
  PharmacistWorklistInsight,
  PrescriptionStatus,
  PrescriptionWorkflowReason,
  PrescriptionWorkflowState,
  UserProfile
} from "../../../../packages/shared-contracts/src";
import {
  acknowledgePrescriptionHandoff,
  assignPrescriptionToMe,
  claimNextUnassigned,
  dismissInternalAlert,
  logCarrierOutreachAttemptAction,
  logPayerOutreachAttemptAction,
  logPrescriberOutreachAttemptAction,
  logSchedulingOutreachAttemptAction,
  logSupplierOutreachAttemptAction,
  logOutreachAttemptAction,
  logoutPharmacist,
  openOperationalAlert,
  resolveInsuranceAction,
  resolveInventoryAction,
  resolveShipmentAction,
  resolvePrescriberAction,
  reviewProviderReplyAction,
  resolveSchedulingFulfillmentAction,
  resolveOutreachAction,
  reviewRefillRequestAction,
  updateShipmentProgressAction,
  unassignPrescription
} from "./actions";
import { PharmacistLoginForm } from "./login-form";
import { PharmacistStatusForm } from "./status-form";
import { PharmacistWorkflowForm } from "./workflow-form";
import { formatPharmacistErrorMessage, formatPharmacistSuccessMessage } from "./feedback.mjs";

const reviewStatuses: PrescriptionStatus[] = ["received", "under_review", "payment_pending", "ready_for_fulfillment", "shipped"];
type OwnerView = "all" | "mine" | "unassigned" | "team";
type HandoffView = "all" | "handoffs" | "needs_ack";
type AlertView = "all" | "unread";
type WorklistView =
  | "all"
  | "priority"
  | "due_soon"
  | "overdue"
  | "watch"
  | "awaiting_external"
  | "in_progress"
  | "patient_replies"
  | "provider_replies";
type DashboardQuery = {
  status?: PrescriptionStatus;
  ownerView: OwnerView;
  handoffView: HandoffView;
  alertView: AlertView;
  worklistView: WorklistView;
  reasonView?: string;
  historyTarget?: string;
  notesOnly: boolean;
};
type PrescriptionSourceMetadata = NonNullable<PharmacistQueueItem["prescription"]["sourceMetadata"]>;

const outreachChannelOptions = ["phone", "sms", "email", "portal", "other"] as const;
const outreachResolutionOptions: Array<{ value: OutreachResolution; label: string }> = [
  { value: "resolved_after_reply", label: "Resolved after reply" },
  { value: "closed_alternate_channel", label: "Closed by alternate channel" },
  { value: "unable_to_reach", label: "Unable to reach patient" }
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
const carrierOutreachChannelOptions: readonly CarrierOutreachChannel[] = [
  "carrier_portal",
  "phone",
  "email",
  "patient",
  "other"
];
const shipmentResolutionOptions: Array<{ value: ShipmentResolution; label: string }> = [
  { value: "tracking_restored", label: "Tracking restored" },
  { value: "redelivery_scheduled", label: "Redelivery scheduled" },
  { value: "pickup_converted", label: "Pickup converted" },
  { value: "replacement_required", label: "Replacement required" },
  { value: "returned_to_sender_confirmed", label: "Returned to sender confirmed" },
  { value: "patient_action_required", label: "Patient action required" }
];
const operationalExceptionFamilyCards: Array<{ family: OperationalExceptionFamily; label: string }> = [
  { family: "insurance", label: "Insurance" },
  { family: "prescriber", label: "Prescriber" },
  { family: "inventory", label: "Inventory" },
  { family: "scheduling", label: "Scheduling" },
  { family: "shipment", label: "Shipment" },
  { family: "outreach", label: "Outreach" },
  { family: "patient_response", label: "Patient response" }
];

function buildPatientAskPlaceholder(kind: "insurance" | "prescriber" | "inventory" | "scheduling" | "shipment") {
  switch (kind) {
    case "insurance":
      return "Example: Ask the patient to confirm updated insurance member ID, BIN, PCN, or other coverage details.";
    case "prescriber":
      return "Example: Ask the patient to contact their prescriber about the refill approval or clarification request.";
    case "inventory":
      return "Example: Ask the patient whether they prefer a partial fill or an alternate stocked option.";
    case "scheduling":
      return "Example: Ask the patient to confirm the delivery window, pickup time, address, or signature plan.";
    case "shipment":
      return "Example: Ask the patient for gate code, drop-off instructions, or signature availability.";
  }
}

async function getToken() {
  return (await cookies()).get(pharmacistCookieName)?.value;
}

async function loadQueue(status?: PrescriptionStatus, focusPrescriptionId?: string): Promise<PharmacistQueueItem[]> {
  const token = await getToken();
  const query = status && !focusPrescriptionId ? `?status=${status}` : "";
  const response = await fetch(`${appConfig.apiBaseUrl}/pharmacist/queue${query}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    cache: "no-store"
  });

  if (!response.ok) {
    return [];
  }

  return (await response.json()) as PharmacistQueueItem[];
}

async function loadCurrentUser(): Promise<UserProfile | null> {
  const token = await getToken();

  if (!token) {
    return null;
  }

  const response = await fetch(`${appConfig.apiBaseUrl}/me`, {
    headers: {
      Authorization: `Bearer ${token}`
    },
    cache: "no-store"
  });

  if (!response.ok) {
    return null;
  }

  return (await response.json()) as UserProfile;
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

async function loadEvents(): Promise<DomainEvent[]> {
  const token = await getToken();

  if (!token) {
    return [];
  }

  const response = await fetch(`${appConfig.apiBaseUrl}/events`, {
    headers: {
      Authorization: `Bearer ${token}`
    },
    cache: "no-store"
  });

  if (!response.ok) {
    return [];
  }

  return (await response.json()) as DomainEvent[];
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

function isPatientFacingNotification(notification: NotificationRecord) {
  return (
    notification.sourceEventType === "prescription.created" ||
    notification.sourceEventType === "prescription.status_changed"
  );
}

function isOperationalAlert(notification: NotificationRecord) {
  return (
    notification.sourceEventType === "prescription.reassigned" ||
    notification.sourceEventType === "prescription.patient_responded" ||
    notification.sourceEventType === "prescription.provider_responded"
  );
}

function formatOperationalAlertLabel(notification: NotificationRecord) {
  if (notification.sourceEventType === "prescription.patient_responded") {
    return "Patient reply";
  }

  if (notification.sourceEventType === "prescription.provider_responded") {
    return "Provider reply";
  }

  return "Shift-change alert";
}

function getPatientTimelineTimestamp(notification: NotificationRecord) {
  return notification.deliveredAt ?? notification.lastAttemptAt ?? notification.createdAt;
}

function getHoursSince(value: string) {
  return Math.max(0, (Date.now() - Date.parse(value)) / (1000 * 60 * 60));
}

function formatQueueAge(value: string) {
  const hours = getHoursSince(value);

  if (hours < 24) {
    return `${Math.max(1, Math.round(hours))}h`;
  }

  return `${Math.max(1, Math.round(hours / 24))}d`;
}

function formatDateTime(value: string) {
  return new Date(value).toLocaleString();
}

function formatStatusLabel(status: PrescriptionStatus) {
  return status.replaceAll("_", " ");
}

function formatWorkflowStateLabel(workflowState: PrescriptionWorkflowState) {
  return workflowState.replaceAll("_", " ");
}

function formatWorkflowReasonLabel(reason?: PrescriptionWorkflowReason) {
  return reason ? reason.replaceAll("_", " ") : "none";
}

function formatSourceChannelLabel(channel?: PrescriptionSourceMetadata["sourceChannel"]) {
  return channel ? channel.replaceAll("_", " ") : "unknown";
}

function buildPrescriptionSourceSummary(item: PharmacistQueueItem) {
  const sourceMetadata = item.prescription.sourceMetadata;

  if (!sourceMetadata) {
    return "Source metadata not captured";
  }

  const segments = [
    `Origin ${sourceMetadata.originatorRole}`,
    `channel ${formatSourceChannelLabel(sourceMetadata.sourceChannel)}`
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
    return formatPrescriberResolutionLabel(
      item.prescriberResolution?.resolution ?? item.prescription.prescriberResolution
    );
  }

  if (item.prescription.workflowStateReason === "provider_question") {
    return "waiting for prescriber follow-up";
  }

  if (item.prescriberIssueSubtype ?? item.prescription.prescriberIssueSubtype) {
    return `tracking ${formatPrescriberSubtypeLabel(
      item.prescriberIssueSubtype ?? item.prescription.prescriberIssueSubtype
    )}`;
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

  return `Reviewed by ${resolvedBy} on ${formatDateTime(resolvedAt)} | ${formatPrescriberResolutionLabel(resolution)}`;
}

function buildProviderNextStepLabel(item: PharmacistQueueItem) {
  if (item.prescription.workflowStateReason === "provider_question") {
    return "Still waiting on provider-side follow-up";
  }

  switch (item.prescription.status) {
    case "received":
    case "under_review":
      return "Back with pharmacist review";
    case "payment_pending":
      return "Moved into payment or coverage confirmation";
    case "ready_for_fulfillment":
      return "Ready for fulfillment prep";
    case "shipped":
      return "Already completed through shipment";
  }
}

function buildLatestPrescriberOutreachSummary(item: PharmacistQueueItem) {
  const latestAttempt = item.recentPrescriberOutreachAttempts?.[0];

  if (!latestAttempt) {
    return null;
  }

  return `${formatDateTime(latestAttempt.attemptedAt)} | ${latestAttempt.channel} | ${latestAttempt.attemptedBy}`;
}

function formatOutreachResolutionLabel(resolution?: OutreachResolution) {
  return resolution ? resolution.replaceAll("_", " ") : "none";
}

function formatInsuranceSubtypeLabel(subtype?: InsuranceIssueSubtype) {
  return subtype ? subtype.replaceAll("_", " ") : "none";
}

function formatPrescriberSubtypeLabel(subtype?: PrescriberIssueSubtype) {
  return subtype ? subtype.replaceAll("_", " ") : "none";
}

function formatInsuranceResolutionLabel(resolution?: InsuranceResolution) {
  return resolution ? resolution.replaceAll("_", " ") : "none";
}

function formatPrescriberResolutionLabel(resolution?: PrescriberResolution) {
  return resolution ? resolution.replaceAll("_", " ") : "none";
}

function formatInventorySubtypeLabel(subtype?: InventoryIssueSubtype) {
  return subtype ? subtype.replaceAll("_", " ") : "none";
}

function formatInventoryResolutionLabel(resolution?: InventoryResolution) {
  return resolution ? resolution.replaceAll("_", " ") : "none";
}

function formatSchedulingFulfillmentSubtypeLabel(subtype?: SchedulingFulfillmentIssueSubtype) {
  return subtype ? subtype.replaceAll("_", " ") : "none";
}

function formatSchedulingFulfillmentResolutionLabel(resolution?: SchedulingFulfillmentResolution) {
  return resolution ? resolution.replaceAll("_", " ") : "none";
}

function formatShipmentIssueSubtypeLabel(subtype?: ShipmentIssueSubtype) {
  return subtype ? subtype.replaceAll("_", " ") : "none";
}

function formatShipmentResolutionLabel(resolution?: ShipmentResolution) {
  return resolution ? resolution.replaceAll("_", " ") : "none";
}

function formatShipmentProgressLabel(progress?: PharmacistQueueItem["prescription"]["shipmentProgress"]) {
  return progress ? progress.replaceAll("_", " ") : "none";
}

function formatPriorityLabel(priority: PharmacistWorklistInsight["priority"]) {
  switch (priority) {
    case "critical":
      return "Critical";
    case "high":
      return "High priority";
    case "medium":
      return "Medium priority";
    case "low":
      return "Routine";
  }
}

function formatMinutes(minutes: number) {
  const absoluteMinutes = Math.abs(minutes);

  if (absoluteMinutes < 60) {
    return `${absoluteMinutes}m`;
  }

  return formatQueueAge(new Date(Date.now() - absoluteMinutes * 60 * 1000).toISOString());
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

function getOperationalExceptionFamily(reason?: PrescriptionWorkflowReason): OperationalExceptionFamily | undefined {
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
    return `Default policy | ${settingsView.workflowPolicy.stageSlaHours.received}/${settingsView.workflowPolicy.stageSlaHours.underReview}/${settingsView.workflowPolicy.stageSlaHours.paymentPending}/${settingsView.workflowPolicy.stageSlaHours.readyForFulfillment}h SLA | stale ${settingsView.workflowPolicy.escalationPolicy.staleBlockedHours}/${settingsView.workflowPolicy.escalationPolicy.stalePausedHours}h`;
  }

  return `${family.replaceAll("_", " ")} policy | ${summarizeFamilyPolicy(settingsView, family)}`;
}

function formatDueCopy(worklist: PharmacistWorklistInsight) {
  if (!worklist.dueAt || worklist.minutesUntilDue === undefined) {
    return "No active SLA timer";
  }

  if (worklist.agingBucket === "overdue") {
    return `${formatMinutes(worklist.minutesUntilDue)} overdue`;
  }

  if (worklist.agingBucket === "due_soon") {
    return `Due in ${formatMinutes(worklist.minutesUntilDue)}`;
  }

  return `Due by ${formatDateTime(worklist.dueAt)}`;
}

function formatAgingLabel(worklist: PharmacistWorklistInsight) {
  switch (worklist.agingBucket) {
    case "overdue":
      return "Overdue";
    case "due_soon":
      return "Due soon";
    case "on_track":
      return "On track";
  }
}

function formatExecutionBucketLabel(worklist: PharmacistWorklistInsight) {
  if (worklist.patientResponseNeedsReview) {
    return "Patient replied";
  }

  if (worklist.providerResponseNeedsReview) {
    return "Provider replied";
  }

  if (worklist.executionBucket === "watch") {
    return worklist.awaitingExternalResponse ? "Awaiting response" : "Watch queue";
  }

  return "Active queue";
}

function buildQueueSummary(queue: PharmacistQueueItem[]) {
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
  const oldestActive = activeQueue.reduce<PharmacistQueueItem | null>((oldest, item) => {
    if (!oldest) {
      return item;
    }

    return Date.parse(item.prescription.createdAt) < Date.parse(oldest.prescription.createdAt) ? item : oldest;
  }, null);
  const criticalCount = activeQueue.filter((item) => item.worklist.priority === "critical").length;
  const highPriorityCount = activeQueue.filter(
    (item) => item.worklist.priority === "critical" || item.worklist.priority === "high"
  ).length;
  const dueSoonCount = activeQueue.filter((item) => item.worklist.agingBucket === "due_soon").length;
  const overdueCount = activeQueue.filter((item) => item.worklist.agingBucket === "overdue").length;
  const inProgressCount = activeQueue.filter((item) => item.prescription.workflowState === "in_progress").length;
  const blockedCount = watchQueue.filter((item) => item.prescription.workflowState === "blocked").length;
  const pausedCount = watchQueue.filter((item) => item.prescription.workflowState === "paused").length;
  const awaitingExternalCount = watchQueue.filter((item) => item.worklist.awaitingExternalResponse).length;
  const patientReplyCount = activeQueue.filter((item) => item.worklist.patientResponseNeedsReview).length;
  const providerReplyCount = queue.filter(
    (item) =>
      (item.prescription.status !== "shipped" || item.prescription.workflowStateReason === "shipment_exception") &&
      item.worklist.providerResponseNeedsReview
  ).length;
  const topPriority = [...activeQueue].sort((left, right) => right.worklist.priorityScore - left.worklist.priorityScore)[0];

  return {
    totalActive: activeQueue.length,
    watchQueueCount: watchQueue.length,
    readyForFulfillment: activeQueue.filter((item) => item.prescription.status === "ready_for_fulfillment").length,
    paymentPending: activeQueue.filter((item) => item.prescription.status === "payment_pending").length,
    criticalCount,
    highPriorityCount,
    dueSoonCount,
    overdueCount,
    inProgressCount,
    blockedCount,
    pausedCount,
    awaitingExternalCount,
    patientReplyCount,
    providerReplyCount,
    oldestActive,
    topPriority
  };
}

function matchesReasonView(item: PharmacistQueueItem, reasonView?: string) {
  if (!reasonView) {
    return true;
  }

  return (
    item.prescription.workflowStateReason === reasonView ||
    item.insuranceIssueSubtype === reasonView ||
    item.prescription.insuranceIssueSubtype === reasonView ||
    item.prescriberIssueSubtype === reasonView ||
    item.prescription.prescriberIssueSubtype === reasonView ||
    item.inventoryIssueSubtype === reasonView ||
    item.prescription.inventoryIssueSubtype === reasonView ||
    item.schedulingFulfillmentIssueSubtype === reasonView ||
    item.prescription.schedulingFulfillmentIssueSubtype === reasonView ||
    item.shipmentIssueSubtype === reasonView ||
    item.prescription.shipmentIssueSubtype === reasonView ||
    item.outreachResolution?.resolution === reasonView ||
    item.prescription.outreachResolution === reasonView
  );
}

function canManagePrescription(
  role: "pharmacist" | "admin",
  sessionUsername: string,
  assignedPharmacistUsername?: string
) {
  return role === "admin" || !assignedPharmacistUsername || assignedPharmacistUsername === sessionUsername;
}

function getHandoffPriority(item: PharmacistQueueItem, sessionUsername: string) {
  if (item.latestHandoff) {
    if (
      item.latestHandoff.nextOwner === sessionUsername &&
      !item.latestHandoff.acknowledgedAt
    ) {
      return 0;
    }

    if (item.latestHandoff.nextOwner === sessionUsername) {
      return 1;
    }

    return 2;
  }

  if (item.prescription.assignedPharmacistUsername === sessionUsername) {
    return 3;
  }

  if (!item.prescription.assignedPharmacistUsername) {
    return 4;
  }

  return 5;
}

function getOperationalPriorityScore(item: PharmacistQueueItem, sessionUsername: string) {
  let score = item.worklist.priorityScore;

  if (item.latestHandoff?.nextOwner === sessionUsername && !item.latestHandoff.acknowledgedAt) {
    score += 200;
  } else if (item.latestHandoff?.nextOwner === sessionUsername) {
    score += 80;
  }

  if (item.prescription.assignedPharmacistUsername === sessionUsername) {
    score += 8;
  }

  return score;
}

function buildPharmacistHref(query: DashboardQuery, overrides: Partial<DashboardQuery> = {}) {
  const next = { ...query, ...overrides };
  const params = new URLSearchParams();

  if (next.status) {
    params.set("status", next.status);
  }

  if (next.ownerView !== "all") {
    params.set("ownerView", next.ownerView);
  }

  if (next.handoffView !== "all") {
    params.set("handoffView", next.handoffView);
  }

  if (next.alertView !== "all") {
    params.set("alertView", next.alertView);
  }

  if (next.worklistView !== "all") {
    params.set("worklistView", next.worklistView);
  }

  if (next.reasonView?.trim()) {
    params.set("reasonView", next.reasonView.trim());
  }

  if (next.historyTarget?.trim()) {
    params.set("historyTarget", next.historyTarget.trim());
  }

  if (next.notesOnly) {
    params.set("notesOnly", "1");
  }

  const queryString = params.toString();
  return queryString ? `/pharmacist?${queryString}` : "/pharmacist";
}

function getQueueCardClassName(item: PharmacistQueueItem, updatedPrescriptionId?: string) {
  const classes = ["panel", "queueCard"];

  if (item.worklist.priority === "critical") {
    classes.push("criticalQueueCard");
  } else if (item.worklist.agingBucket === "overdue") {
    classes.push("overdueQueueCard");
  }

  if (updatedPrescriptionId === item.prescription.id) {
    classes.push("spotlightCard");
  }

  if (item.worklist.providerResponseNeedsReview) {
    classes.push("unreadAlertItem");
  }

  return classes.join(" ");
}

function matchesQueueDashboardFilters(
  item: PharmacistQueueItem,
  filters: {
    selectedStatus?: PrescriptionStatus;
    ownerView: OwnerView;
    handoffView: HandoffView;
    worklistView: WorklistView;
    reasonView?: string;
    username: string;
  }
) {
  if (filters.ownerView === "mine" && item.prescription.assignedPharmacistUsername !== filters.username) {
    return false;
  }

  if (filters.ownerView === "unassigned" && item.prescription.assignedPharmacistUsername) {
    return false;
  }

  if (
    filters.ownerView === "team" &&
    (!item.prescription.assignedPharmacistUsername || item.prescription.assignedPharmacistUsername === filters.username)
  ) {
    return false;
  }

  if (filters.handoffView === "handoffs" && !item.latestHandoff) {
    return false;
  }

  if (
    filters.handoffView === "needs_ack" &&
    !(item.latestHandoff?.nextOwner === filters.username && !item.latestHandoff.acknowledgedAt)
  ) {
    return false;
  }

  if (filters.selectedStatus && item.prescription.status !== filters.selectedStatus) {
    return false;
  }

  if (!matchesReasonView(item, filters.reasonView)) {
    return false;
  }

  if (filters.worklistView === "overdue") {
    return item.worklist.agingBucket === "overdue";
  }

  if (filters.worklistView === "due_soon") {
    return item.worklist.agingBucket === "due_soon";
  }

  if (filters.worklistView === "priority") {
    return item.worklist.priority === "critical" || item.worklist.priority === "high";
  }

  if (filters.worklistView === "watch") {
    return item.worklist.executionBucket === "watch";
  }

  if (filters.worklistView === "awaiting_external") {
    return item.worklist.awaitingExternalResponse;
  }

  if (filters.worklistView === "in_progress") {
    return item.prescription.workflowState === "in_progress";
  }

  if (filters.worklistView === "patient_replies") {
    return item.worklist.patientResponseNeedsReview;
  }

  if (filters.worklistView === "provider_replies") {
    return item.worklist.providerResponseNeedsReview;
  }

  return true;
}

type PharmacistPageProps = {
  searchParams?: Promise<{
    status?: PrescriptionStatus;
    ownerView?: OwnerView;
    handoffView?: HandoffView;
    alertView?: AlertView;
    worklistView?: WorklistView;
    reasonView?: string;
    updated?: string;
    action?: string;
    prescriptionId?: string;
    statusLabel?: string;
    historyTarget?: string;
    notesOnly?: string;
    error?: string;
    errorAction?: string;
  }>;
};

export default async function PharmacistPage({ searchParams }: PharmacistPageProps) {
  const token = await getToken();
  const session = verifyPharmacistSessionToken(token);

  if (!session) {
    return (
      <main className="shell">
        <PharmacistLoginForm />
      </main>
    );
  }

  const resolvedSearchParams = await searchParams;
  const selectedStatus = resolvedSearchParams?.status;
  const ownerView = resolvedSearchParams?.ownerView ?? "all";
  const handoffView = resolvedSearchParams?.handoffView ?? "all";
  const alertView = resolvedSearchParams?.alertView ?? "all";
  const worklistView = resolvedSearchParams?.worklistView ?? "all";
  const reasonView = resolvedSearchParams?.reasonView?.trim();
  const updateSucceeded = resolvedSearchParams?.updated === "1";
  const updateAction = resolvedSearchParams?.action?.trim();
  const updatedPrescriptionId = resolvedSearchParams?.prescriptionId;
  const updatedStatusLabel = resolvedSearchParams?.statusLabel?.trim();
  const updateError = resolvedSearchParams?.error;
  const updateErrorAction = resolvedSearchParams?.errorAction?.trim();
  const historyTarget = resolvedSearchParams?.historyTarget?.trim();
  const notesOnly = resolvedSearchParams?.notesOnly === "1";
  const dashboardQuery: DashboardQuery = {
    status: selectedStatus,
    ownerView,
    handoffView,
    alertView,
    worklistView,
    reasonView,
    historyTarget,
    notesOnly
  };
  const currentUser = await loadCurrentUser();
  const workflowPermissions = currentUser?.workflowPermissions ?? [];
  const canViewQueue = workflowPermissions.includes("queue:view");
  const canViewAudit = workflowPermissions.includes("audit:view");
  const canViewEvents = workflowPermissions.includes("events:view");
  const canViewNotifications = workflowPermissions.includes("notifications:view");
  const canUpdatePrescriptionStatus = workflowPermissions.includes("prescription:status:update");
  const [queue, auditLog, events, notifications, analytics, settingsView] = await Promise.all([
    canViewQueue ? loadQueue(selectedStatus, updatedPrescriptionId) : Promise.resolve([]),
    canViewAudit ? loadAuditLog() : Promise.resolve([]),
    canViewEvents ? loadEvents() : Promise.resolve([]),
    canViewNotifications ? loadNotifications() : Promise.resolve([]),
    canViewQueue ? loadOperationalAnalytics() : Promise.resolve(null),
    canViewQueue ? loadOperationalSettings() : Promise.resolve(null)
  ]);
  const filteredAuditLog = auditLog.filter((entry) => {
    if (historyTarget && entry.targetId !== historyTarget) {
      return false;
    }

    if (notesOnly && !entry.details.note) {
      return false;
    }

    return true;
  });
  const filteredEvents = events.filter((event) => {
    if (historyTarget && event.aggregateId !== historyTarget) {
      return false;
    }

    if (!notesOnly) {
      return true;
    }

    return (
      (event.eventType === "prescription.status_changed" && Boolean(event.payload.note)) ||
      (event.eventType === "prescription.workflow_updated" && Boolean(event.payload.note))
    );
  });
  const filteredNotifications = notifications.filter((notification) => {
    if (!isPatientFacingNotification(notification)) {
      return false;
    }

    if (historyTarget && notification.relatedPrescriptionId !== historyTarget) {
      return false;
    }

    if (notesOnly) {
      return false;
    }

    return true;
  });
  const operationalAlerts = notifications.filter((notification) => {
    if (!isOperationalAlert(notification)) {
      return false;
    }

    if (historyTarget && notification.relatedPrescriptionId !== historyTarget) {
      return false;
    }

    if (notification.dismissedAt) {
      return false;
    }

    return true;
  });
  const unreadOperationalAlerts = operationalAlerts.filter((notification) => !notification.readAt);
  const visibleOperationalAlerts = operationalAlerts.filter((notification) => {
    if (alertView === "unread") {
      return !notification.readAt;
    }

    return true;
  });
  const queueFilterContext = {
    selectedStatus,
    ownerView,
    handoffView,
    worklistView,
    reasonView,
    username: session.username
  };
  const visibleQueue = queue
    .filter((item) => {
      return updatedPrescriptionId === item.prescription.id || matchesQueueDashboardFilters(item, queueFilterContext);
    })
    .sort((left, right) => {
      const operationalScoreDiff =
        getOperationalPriorityScore(right, session.username) - getOperationalPriorityScore(left, session.username);

      if (operationalScoreDiff !== 0) {
        return operationalScoreDiff;
      }

      const leftDueAt = left.worklist.dueAt ? Date.parse(left.worklist.dueAt) : Number.MAX_SAFE_INTEGER;
      const rightDueAt = right.worklist.dueAt ? Date.parse(right.worklist.dueAt) : Number.MAX_SAFE_INTEGER;

      if (leftDueAt !== rightDueAt) {
        return leftDueAt - rightDueAt;
      }

      const handoffTimeDiff =
        Date.parse(right.latestHandoff?.occurredAt ?? "1970-01-01T00:00:00.000Z") -
        Date.parse(left.latestHandoff?.occurredAt ?? "1970-01-01T00:00:00.000Z");

      if (handoffTimeDiff !== 0) {
        return handoffTimeDiff;
      }

      const priorityDiff = getHandoffPriority(left, session.username) - getHandoffPriority(right, session.username);

      if (priorityDiff !== 0) {
        return priorityDiff;
      }

      return Date.parse(left.prescription.createdAt) - Date.parse(right.prescription.createdAt);
    });
  const focusedQueueItem = updatedPrescriptionId
    ? queue.find((item) => item.prescription.id === updatedPrescriptionId)
    : undefined;
  const focusedPrescriptionIncludedBypass = Boolean(
    focusedQueueItem && !matchesQueueDashboardFilters(focusedQueueItem, queueFilterContext)
  );
  const handoffQueue = visibleQueue.filter((item) => item.latestHandoff);
  const unacknowledgedHandoffs = queue.filter(
    (item) => item.latestHandoff?.nextOwner === session.username && !item.latestHandoff.acknowledgedAt
  );
  const queueSummary = buildQueueSummary(queue);
  const mineCount = queue.filter((item) => item.prescription.assignedPharmacistUsername === session.username).length;
  const unassignedCount = queue.filter((item) => !item.prescription.assignedPharmacistUsername).length;
  const teamOwnedCount = queue.filter(
    (item) =>
      Boolean(item.prescription.assignedPharmacistUsername) &&
      item.prescription.assignedPharmacistUsername !== session.username
  ).length;
  const ownershipAuditLog = filteredAuditLog.filter((entry) =>
    entry.action === "prescription.claimed" ||
    entry.action === "prescription.reassigned" ||
    entry.action === "prescription.released" ||
    entry.action === "prescription.handoff_acknowledged"
  );

  return (
    <main className="shell">
      <section className="panel">
        <p className="eyebrow">Pharmacist Queue</p>
        <h1>Review and prioritize prescriptions with SLA-aware worklists</h1>
        <p className="lede">
          The queue now highlights overdue prescriptions, due-soon work, and shift-change pickups
          so pharmacists can move the right prescriptions first.
        </p>
        {updateSucceeded ? (
          <p className="successCopy">
            {formatPharmacistSuccessMessage(updateAction, updatedPrescriptionId, updatedStatusLabel)}
            {updatedPrescriptionId ? (
              <>
                {" "}
                <a href={`#prescription-${updatedPrescriptionId}`}>Jump to prescription</a>
              </>
            ) : null}
          </p>
        ) : null}
        {updateError ? (
          <p className="errorCopy">
            {formatPharmacistErrorMessage(updateErrorAction, updatedPrescriptionId, updateError)}
            {updatedPrescriptionId ? (
              <>
                {" "}
                <a href={`#prescription-${updatedPrescriptionId}`}>Jump to prescription</a>
              </>
            ) : null}
          </p>
        ) : null}
        <div className="sessionRow">
          <div className="headerStatusRow">
            <p className="mutedCopy">
              Signed in as {session.displayName} ({session.role})
            </p>
            <a
              href={buildPharmacistHref(dashboardQuery, { alertView: "unread" })}
              className={`alertBadge${unreadOperationalAlerts.length > 0 ? " alertBadgeActive" : ""}`}
            >
              Unread alerts {unreadOperationalAlerts.length}
            </a>
          </div>
          <form action={logoutPharmacist}>
            <button type="submit" className="secondary">Sign out</button>
          </form>
        </div>
        <p className="mutedCopy">
          Data scope: {currentUser?.accessScope ?? "unknown"} | workflow permissions: {workflowPermissions.join(", ") || "none"}
        </p>
        {focusedPrescriptionIncludedBypass ? (
          <p className="mutedCopy">
            The focused prescription is still shown below even though your current filters would normally hide it.
          </p>
        ) : null}
        <div className="filterRow">
          <a href={buildPharmacistHref(dashboardQuery, { status: undefined })} className={!selectedStatus ? "filterChip activeChip" : "filterChip"}>
            All
          </a>
          {reviewStatuses.map((status) => (
            <a
              key={status}
              href={buildPharmacistHref(dashboardQuery, { status })}
              className={selectedStatus === status ? "filterChip activeChip" : "filterChip"}
            >
              {formatStatusLabel(status)}
            </a>
          ))}
        </div>
        <div className="filterRow">
          <a
            href={buildPharmacistHref(dashboardQuery, { ownerView: "all" })}
            className={ownerView === "all" ? "filterChip activeChip" : "filterChip"}
          >
            All ownership
          </a>
          <a
            href={buildPharmacistHref(dashboardQuery, { ownerView: "mine" })}
            className={ownerView === "mine" ? "filterChip activeChip" : "filterChip"}
          >
            Mine
          </a>
          <a
            href={buildPharmacistHref(dashboardQuery, { ownerView: "unassigned" })}
            className={ownerView === "unassigned" ? "filterChip activeChip" : "filterChip"}
          >
            Unassigned
          </a>
          <a
            href={buildPharmacistHref(dashboardQuery, { ownerView: "team" })}
            className={ownerView === "team" ? "filterChip activeChip" : "filterChip"}
          >
            Team owned
          </a>
        </div>
        <div className="filterRow">
          <a
            href={buildPharmacistHref(dashboardQuery, { handoffView: "all" })}
            className={handoffView === "all" ? "filterChip activeChip" : "filterChip"}
          >
            All queue work
          </a>
          <a
            href={buildPharmacistHref(dashboardQuery, { handoffView: "handoffs" })}
            className={handoffView === "handoffs" ? "filterChip activeChip" : "filterChip"}
          >
            Handoffs only
          </a>
          <a
            href={buildPharmacistHref(dashboardQuery, { handoffView: "needs_ack" })}
            className={handoffView === "needs_ack" ? "filterChip activeChip" : "filterChip"}
          >
            Needs acknowledgment
          </a>
        </div>
        <div className="filterRow">
          <a
            href={buildPharmacistHref(dashboardQuery, { worklistView: "all" })}
            className={worklistView === "all" ? "filterChip activeChip" : "filterChip"}
          >
            Full worklist
          </a>
          <a
            href={buildPharmacistHref(dashboardQuery, { worklistView: "priority" })}
            className={worklistView === "priority" ? "filterChip activeChip" : "filterChip"}
          >
            High priority
          </a>
          <a
            href={buildPharmacistHref(dashboardQuery, { worklistView: "due_soon" })}
            className={worklistView === "due_soon" ? "filterChip activeChip" : "filterChip"}
          >
            Due soon
          </a>
          <a
            href={buildPharmacistHref(dashboardQuery, { worklistView: "overdue" })}
            className={worklistView === "overdue" ? "filterChip activeChip" : "filterChip"}
          >
            Overdue
          </a>
          <a
            href={buildPharmacistHref(dashboardQuery, { worklistView: "in_progress" })}
            className={worklistView === "in_progress" ? "filterChip activeChip" : "filterChip"}
          >
            In progress
          </a>
          <a
            href={buildPharmacistHref(dashboardQuery, { worklistView: "patient_replies" })}
            className={worklistView === "patient_replies" ? "filterChip activeChip" : "filterChip"}
          >
            Patient replies
          </a>
          <a
            href={buildPharmacistHref(dashboardQuery, { worklistView: "provider_replies" })}
            className={worklistView === "provider_replies" ? "filterChip activeChip" : "filterChip"}
          >
            Provider replies
          </a>
          <a
            href={buildPharmacistHref(dashboardQuery, { worklistView: "watch" })}
            className={worklistView === "watch" ? "filterChip activeChip" : "filterChip"}
          >
            Watch queue
          </a>
          <a
            href={buildPharmacistHref(dashboardQuery, { worklistView: "awaiting_external" })}
            className={worklistView === "awaiting_external" ? "filterChip activeChip" : "filterChip"}
          >
            Awaiting response
          </a>
        </div>
        {reasonView ? (
          <div className="filterRow">
            <span className="filterChip">reason {reasonView.replaceAll("_", " ")}</span>
            <a href={buildPharmacistHref(dashboardQuery, { reasonView: undefined })} className="filterChip">
              Clear reason filter
            </a>
          </div>
        ) : null}
        <form action="/pharmacist" className="queueForm">
          <input type="hidden" name="status" value={selectedStatus ?? ""} />
          <input type="hidden" name="ownerView" value={ownerView} />
          <input type="hidden" name="handoffView" value={handoffView} />
          <input type="hidden" name="alertView" value={alertView} />
          <input type="hidden" name="worklistView" value={worklistView} />
          <input type="hidden" name="reasonView" value={reasonView ?? ""} />
          <label>
            History prescription filter
            <input
              name="historyTarget"
              type="text"
              defaultValue={historyTarget ?? ""}
              placeholder="rx_..."
            />
          </label>
          <label>
            <input name="notesOnly" type="checkbox" value="1" defaultChecked={notesOnly} />
            Show note-bearing history only
          </label>
          <button type="submit">Apply history filters</button>
        </form>
        {canViewQueue ? (
          <form action={claimNextUnassigned} className="queueForm">
            <button type="submit">Claim highest-priority unassigned</button>
          </form>
        ) : null}
      </section>

      {settingsView ? (
        <section className="panel">
          <p className="eyebrow">Current Workflow Policy</p>
          <h2>Active SLA and escalation rules behind the queue</h2>
          <div className="dashboardGrid">
            <article className="panel queueCard">
              <p className="eyebrow">Stage SLAs</p>
              <p className="mutedCopy">
                received {settingsView.workflowPolicy.stageSlaHours.received}h | review{" "}
                {settingsView.workflowPolicy.stageSlaHours.underReview}h | payment{" "}
                {settingsView.workflowPolicy.stageSlaHours.paymentPending}h | ready to fill{" "}
                {settingsView.workflowPolicy.stageSlaHours.readyForFulfillment}h
              </p>
            </article>
            <article className="panel queueCard">
              <p className="eyebrow">Escalation windows</p>
              <p className="mutedCopy">
                blocked becomes stale after {settingsView.workflowPolicy.escalationPolicy.staleBlockedHours}h |
                paused becomes stale after {settingsView.workflowPolicy.escalationPolicy.stalePausedHours}h
              </p>
            </article>
            <article className="panel queueCard">
              <p className="eyebrow">Patient follow-up</p>
              <p className="mutedCopy">
                reminders every {settingsView.workflowPolicy.patientResponseAutomation.reminderIntervalHours}h up to{" "}
                {settingsView.workflowPolicy.patientResponseAutomation.maxReminders} time
                {settingsView.workflowPolicy.patientResponseAutomation.maxReminders === 1 ? "" : "s"} |
                escalates after {settingsView.workflowPolicy.patientResponseAutomation.escalationHours}h
              </p>
            </article>
          </div>
          <div className="timeline">
            {operationalExceptionFamilyCards.map((familyCard) => {
              const policy = settingsView.workflowPolicy.familyPolicies[familyCard.family];
              const isCustomized =
                policy.stageSlaHours.received !== settingsView.workflowPolicy.stageSlaHours.received ||
                policy.stageSlaHours.underReview !== settingsView.workflowPolicy.stageSlaHours.underReview ||
                policy.stageSlaHours.paymentPending !== settingsView.workflowPolicy.stageSlaHours.paymentPending ||
                policy.stageSlaHours.readyForFulfillment !==
                  settingsView.workflowPolicy.stageSlaHours.readyForFulfillment ||
                policy.escalationPolicy.staleBlockedHours !==
                  settingsView.workflowPolicy.escalationPolicy.staleBlockedHours ||
                policy.escalationPolicy.stalePausedHours !==
                  settingsView.workflowPolicy.escalationPolicy.stalePausedHours ||
                policy.patientResponseAutomation.reminderIntervalHours !==
                  settingsView.workflowPolicy.patientResponseAutomation.reminderIntervalHours ||
                policy.patientResponseAutomation.escalationHours !==
                  settingsView.workflowPolicy.patientResponseAutomation.escalationHours ||
                policy.patientResponseAutomation.maxReminders !==
                  settingsView.workflowPolicy.patientResponseAutomation.maxReminders;

              return (
                <article className="timelineItem" key={`pharmacist-family-policy-${familyCard.family}`}>
                  <h2>{familyCard.label}{isCustomized ? " | customized" : " | default"}</h2>
                  <p className="mutedCopy">{isCustomized ? "Custom family timing is active." : "Using default workflow timing."}</p>
                  <p className="mutedCopy">{summarizeFamilyPolicy(settingsView, familyCard.family)}</p>
                </article>
              );
            })}
          </div>
        </section>
      ) : null}

        {canViewQueue ? (
        <section className="dashboardGrid">
          <article className="panel queueCard">
            <p className="eyebrow">Active Queue</p>
            <h2>{queueSummary.totalActive}</h2>
            <p className="mutedCopy">Prescriptions still moving through review, payment, or fulfillment.</p>
          </article>
          <article className="panel queueCard criticalQueueCard">
            <p className="eyebrow">Critical</p>
            <h2>{queueSummary.criticalCount}</h2>
            <p className="mutedCopy">Prescriptions already past SLA or blocked by handoff acknowledgment.</p>
          </article>
          <article className="panel queueCard overdueQueueCard">
            <p className="eyebrow">Overdue</p>
            <h2>{queueSummary.overdueCount}</h2>
            <p className="mutedCopy">Queue items that have exceeded the current workflow stage SLA.</p>
          </article>
          <article className="panel queueCard">
            <p className="eyebrow">Due Soon</p>
            <h2>{queueSummary.dueSoonCount}</h2>
            <p className="mutedCopy">Prescriptions close enough to SLA that they should be pulled forward now.</p>
          </article>
          <article className="panel queueCard">
            <p className="eyebrow">In Progress</p>
            <h2>{queueSummary.inProgressCount}</h2>
            <p className="mutedCopy">Prescriptions actively picked up by a pharmacist right now.</p>
          </article>
          <article className="panel queueCard">
            <p className="eyebrow">Patient Replies</p>
            <h2>{queueSummary.patientReplyCount}</h2>
            <p className="mutedCopy">Patients who already answered the team and are ready to move forward again.</p>
          </article>
          <article className="panel queueCard">
            <p className="eyebrow">Provider Replies</p>
            <h2>{queueSummary.providerReplyCount}</h2>
            <p className="mutedCopy">Prescribers who sent a secure update back and now need pharmacist review.</p>
          </article>
          <article className="panel queueCard">
            <p className="eyebrow">Assigned To Me</p>
            <h2>{mineCount}</h2>
            <p className="mutedCopy">Prescriptions currently owned by your account.</p>
          </article>
          <article className="panel queueCard">
            <p className="eyebrow">Unassigned</p>
            <h2>{unassignedCount}</h2>
            <p className="mutedCopy">Queue items available for a pharmacist to claim.</p>
          </article>
          <article className="panel queueCard">
            <p className="eyebrow">Team Owned</p>
            <h2>{teamOwnedCount}</h2>
            <p className="mutedCopy">Prescriptions currently claimed by another pharmacist.</p>
          </article>
          <article className="panel queueCard handoffMetricCard">
            <p className="eyebrow">Needs Acknowledgment</p>
            <h2>{unacknowledgedHandoffs.length}</h2>
            <p className="mutedCopy">
              Reassigned prescriptions waiting for you to confirm shift-change pickup.
            </p>
          </article>
          <article className="panel queueCard">
            <p className="eyebrow">Watch Queue</p>
            <h2>{queueSummary.watchQueueCount}</h2>
            <p className="mutedCopy">Paused or blocked prescriptions pulled out of the active SLA lane.</p>
          </article>
          <article className="panel queueCard">
            <p className="eyebrow">Awaiting Response</p>
            <h2>{queueSummary.awaitingExternalCount}</h2>
            <p className="mutedCopy">Prescriptions waiting on patient, payer, or prescriber follow-up.</p>
          </article>
          <article className="panel queueCard">
            <p className="eyebrow">Blocked</p>
            <h2>{queueSummary.blockedCount}</h2>
            <p className="mutedCopy">Execution blockers that need operational escalation to clear.</p>
          </article>
          <article className="panel queueCard">
            <p className="eyebrow">Ready To Fill</p>
            <h2>{queueSummary.readyForFulfillment}</h2>
            <p className="mutedCopy">Approved prescriptions ready for fulfillment handoff.</p>
          </article>
          <article className="panel queueCard">
            <p className="eyebrow">Top Priority</p>
            <h2>{queueSummary.topPriority?.prescription.id ?? "None"}</h2>
            <p className="mutedCopy">
              {queueSummary.topPriority
                ? `${queueSummary.topPriority.patient.firstName} ${queueSummary.topPriority.patient.lastName} | ${formatPriorityLabel(queueSummary.topPriority.worklist.priority)} | ${formatDueCopy(queueSummary.topPriority.worklist)}`
                : "No active work right now."}
            </p>
          </article>
          <article className="panel queueCard">
            <p className="eyebrow">Attention Horizon</p>
            <h2>{queueSummary.highPriorityCount}</h2>
            <p className="mutedCopy">
              High and critical prescriptions at the front of the operational worklist, including fresh patient and provider replies that can resume immediately.
              {queueSummary.oldestActive
                ? ` Oldest active item: ${queueSummary.oldestActive.prescription.id} (${formatQueueAge(queueSummary.oldestActive.prescription.createdAt)} old).`
                : " No aging items right now."}
            </p>
          </article>
        </section>
      ) : null}

        {canViewQueue && analytics ? (
        <>
          <section className="panel">
            <p className="eyebrow">Operational Hotspots</p>
            <h2>Exception-family backlog and recovery signals in your current scope</h2>
            <p className="mutedCopy">
              Generated {new Date(analytics.generatedAt).toLocaleString()} from the prescriptions and events you can access.
            </p>
            <div className="dashboardGrid">
              {analytics.summaryByFamily.map((family) => (
                <article className="panel queueCard" key={`pharmacist-family-${family.family}`}>
                  <p className="eyebrow">{family.label}</p>
                  <h2>{family.totalOpen}</h2>
                  <p className="mutedCopy">
                    blocked {family.blocked} | paused {family.paused} | pending {family.pending}
                  </p>
                  <p className="mutedCopy">
                    awaiting external {family.awaitingExternalCount} | health {family.healthSignal} | net {formatSignedDelta(family.netChangeLast7Days)}
                  </p>
                  <p className="mutedCopy">
                    new 7d {family.newLast7Days} vs prev {family.newPrevious7Days} ({formatSignedDelta(family.intakeDelta)}) | resolved 7d {family.resolvedLast7Days} vs prev {family.resolvedPrevious7Days} ({formatSignedDelta(family.resolutionDelta)})
                  </p>
                  <p className="mutedCopy">oldest open {formatAnalyticsAge(family.oldestOpenAgeHours)}</p>
                  <a
                    href={buildPharmacistHref(dashboardQuery, {
                      reasonView:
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
                                    : "payment_outreach",
                      worklistView:
                        family.family === "shipment" || family.family === "patient_response" || family.family === "outreach"
                          ? "watch"
                          : "all"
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
            <p className="eyebrow">Backlog Focus</p>
            <h2>Where the team is getting stuck right now</h2>
            <div className="dashboardGrid">
              <article className="panel queueCard">
                <p className="eyebrow">Blocked backlog</p>
                <h2>{analytics.backlog.blockedCount}</h2>
                <p className="mutedCopy">Current blockers still waiting on intervention.</p>
              </article>
              <article className="panel queueCard">
                <p className="eyebrow">Paused backlog</p>
                <h2>{analytics.backlog.pausedCount}</h2>
                <p className="mutedCopy">Paused work that still needs monitoring.</p>
              </article>
              <article className="panel queueCard">
                <p className="eyebrow">Shipment exceptions</p>
                <h2>{analytics.backlog.shipmentExceptionCount}</h2>
                <p className="mutedCopy">Delivery recovery work still operationally visible.</p>
              </article>
              <article className="panel queueCard">
                <p className="eyebrow">Awaiting external</p>
                <h2>{analytics.backlog.watchAwaitingExternalCount}</h2>
                <p className="mutedCopy">Watch-queue work still waiting on outside response.</p>
              </article>
            </div>
            <div className="dashboardGrid">
              <article className="panel queueCard">
                <p className="eyebrow">Top exception reasons</p>
                <div className="timeline">
                  {analytics.hotspots.exceptionReasons.map((hotspot) => (
                    <article className="timelineItem" key={`pharmacist-hotspot-${hotspot.family}-${hotspot.label}`}>
                      <h2>{hotspot.label}</h2>
                      <p>
                        {hotspot.family.replaceAll("_", " ")} | {hotspot.count} open prescriptions
                      </p>
                      <a
                        href={buildPharmacistHref(dashboardQuery, {
                          reasonView: hotspot.label.replaceAll(" ", "_")
                        })}
                        className="filterChip"
                      >
                        Drill into queue
                      </a>
                    </article>
                  ))}
                </div>
              </article>
              <article className="panel queueCard">
                <p className="eyebrow">Owner concentration</p>
                <div className="timeline">
                  {analytics.hotspots.pharmacists.length > 0 ? analytics.hotspots.pharmacists.map((hotspot) => (
                    <article className="timelineItem" key={`pharmacist-owner-${hotspot.owner}`}>
                      <h2>{hotspot.owner}</h2>
                      <p>
                        active {hotspot.activeCount} | blocked {hotspot.blockedCount} | overdue {hotspot.overdueCount} | patient replies {hotspot.patientReplyCount}
                      </p>
                      <a
                        href={buildPharmacistHref(dashboardQuery, {
                          ownerView: hotspot.owner === session.username ? "mine" : "team"
                        })}
                        className="filterChip"
                      >
                        View queue
                      </a>
                    </article>
                  )) : (
                    <article className="timelineItem">
                      <h2>No owner concentration yet</h2>
                      <p>Shared workload hotspots will appear here once ownership spreads across the team.</p>
                    </article>
                  )}
                </div>
              </article>
              <article className="panel queueCard">
                <p className="eyebrow">7-day recovery trend</p>
                <div className="timeline">
                  {analytics.trends.map((trend) => (
                    <article className="timelineItem" key={`pharmacist-trend-${trend.family}`}>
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
            </div>
          </section>
        </>
      ) : null}

        {canViewQueue ? (
        <section className="panel">
          <p className="eyebrow">Shift Change</p>
          <h2>Handoff queue</h2>
          <p className="mutedCopy">
            Incoming handoffs stay near the top of the worklist, and unacknowledged pickups are escalated into the critical bucket.
          </p>
          <div className="handoffSummaryBar">
            <p className="mutedCopy">
              {unacknowledgedHandoffs.length > 0
                ? `${unacknowledgedHandoffs.length} handoff${unacknowledgedHandoffs.length === 1 ? "" : "s"} still need your acknowledgment.`
                : "No incoming handoffs are waiting on your acknowledgment right now."}
            </p>
          </div>
          <div className="timeline">
            {handoffQueue.length > 0 ? (
              handoffQueue.map((item) => {
                const handoff = item.latestHandoff;

                if (!handoff) {
                  return null;
                }

                const canAcknowledge =
                  handoff.nextOwner === session.username &&
                  !handoff.acknowledgedAt &&
                  item.prescription.assignedPharmacistUsername === session.username;

                return (
                  <article
                    className={`timelineItem handoffItem${updatedPrescriptionId === item.prescription.id ? " spotlightCard" : ""}`}
                    key={`handoff-${item.prescription.id}`}
                    id={`prescription-${item.prescription.id}`}
                  >
                    <div className="handoffHeader">
                      <div>
                        <p className="eyebrow">Prescription {item.prescription.id}</p>
                        <h2>
                          {item.patient.firstName} {item.patient.lastName}
                        </h2>
                      </div>
                      <div className="worklistBadgeRow">
                        <span className={`priorityPill priority-${item.worklist.priority}`}>{formatPriorityLabel(item.worklist.priority)}</span>
                        <span className={`agingPill aging-${item.worklist.agingBucket}`}>{formatAgingLabel(item.worklist)}</span>
                        <div className="statusBadge">{formatStatusLabel(item.prescription.status)}</div>
                      </div>
                    </div>
                    <p>
                      {item.prescription.medicationName} | owner {handoff.previousOwner ?? "unassigned"} to{" "}
                      {handoff.nextOwner ?? "unassigned"}
                    </p>
                    <p className="handoffNote">{handoff.note}</p>
                    <p className="mutedCopy">
                      {formatDueCopy(item.worklist)} | stage age {formatQueueAge(item.worklist.currentStageStartedAt)} | handoff logged {formatDateTime(handoff.occurredAt)}
                      {handoff.acknowledgedAt
                        ? ` | acknowledged by ${handoff.acknowledgedBy ?? "team"} at ${formatDateTime(handoff.acknowledgedAt)}`
                        : " | waiting for acknowledgment"}
                    </p>
                    {canAcknowledge ? (
                      <form action={acknowledgePrescriptionHandoff} className="queueForm">
                        <input type="hidden" name="prescriptionId" value={item.prescription.id} />
                        <button type="submit">Acknowledge handoff</button>
                      </form>
                    ) : null}
                  </article>
                );
              })
            ) : (
              <article className="timelineItem">
                <h2>No handoffs waiting</h2>
                <p>The shift-change queue will populate when a pharmacist reassigns claimed work with a note.</p>
              </article>
            )}
          </div>
        </section>
      ) : null}

      <section className="dashboardGrid">
          {!canViewQueue ? (
          <article className="panel queueCard">
            <h2>Queue access disabled</h2>
            <p className="mutedCopy">An admin needs to grant the queue:view permission for this account.</p>
          </article>
        ) : visibleQueue.length > 0 ? (
          visibleQueue.map((item) => (
            <article
              className={getQueueCardClassName(item, updatedPrescriptionId)}
              key={item.prescription.id}
              id={`prescription-${item.prescription.id}`}
            >
              <div className="worklistBadgeRow">
                <span className={`priorityPill priority-${item.worklist.priority}`}>{formatPriorityLabel(item.worklist.priority)}</span>
                <span className={`agingPill aging-${item.worklist.agingBucket}`}>{formatAgingLabel(item.worklist)}</span>
                <span className={`executionPill execution-${item.worklist.executionBucket}`}>{formatExecutionBucketLabel(item.worklist)}</span>
                <div className="statusBadge">{formatStatusLabel(item.prescription.status)}</div>
              </div>
              <p className="eyebrow">Prescription {item.prescription.id}</p>
              <h2>
                {item.patient.firstName} {item.patient.lastName}
              </h2>
              <p>{item.prescription.medicationName}</p>
              <p className="mutedCopy">
                Qty {item.prescription.quantity} | DOB {item.patient.dateOfBirth} | {item.patient.email}
              </p>
              <p className="mutedCopy">
                Insurance {item.patient.insurancePayerName} | member {item.patient.insuranceMemberId}
                {item.patient.insuranceGroupNumber ? ` | group ${item.patient.insuranceGroupNumber}` : ""}
              </p>
              <p className="mutedCopy">
                Notifications: email {item.patient.notificationPreferences.emailEnabled ? "on" : "off"} | sms{" "}
                {item.patient.notificationPreferences.smsEnabled ? "on" : "off"}
              </p>
              <div className="handoffPanel">
                <p className="eyebrow">Prescription source</p>
                <p className="mutedCopy">{buildPrescriptionSourceSummary(item)}</p>
                <p className="mutedCopy">
                  Received{" "}
                  {formatDateTime(
                    item.prescription.sourceMetadata?.receivedAt ?? item.prescription.createdAt
                  )}
                  {item.prescription.sourceMetadata?.receivedBy
                    ? ` | accepted by ${item.prescription.sourceMetadata.receivedBy}`
                    : ""}
                </p>
                {buildProviderContactSummary(item) ? (
                  <p className="mutedCopy">Provider contact: {buildProviderContactSummary(item)}</p>
                ) : null}
              </div>
              <div className="worklistPanel">
                <p className="eyebrow">Operational priority</p>
                <p className="mutedCopy">
                  {formatDueCopy(item.worklist)} | stage age {formatQueueAge(item.worklist.currentStageStartedAt)} | owner{" "}
                  {item.prescription.assignedPharmacistUsername ?? "unassigned"}
                </p>
                <p className="mutedCopy">
                  Execution state: {formatWorkflowStateLabel(item.prescription.workflowState)} | reason:{" "}
                  {formatWorkflowReasonLabel(item.prescription.workflowStateReason)}
                  {item.insuranceIssueSubtype || item.prescription.insuranceIssueSubtype
                    ? ` | insurance subtype ${formatInsuranceSubtypeLabel(
                        item.insuranceIssueSubtype ?? item.prescription.insuranceIssueSubtype
                      )}`
                    : ""}
                  {item.prescriberIssueSubtype || item.prescription.prescriberIssueSubtype
                    ? ` | prescriber subtype ${formatPrescriberSubtypeLabel(
                        item.prescriberIssueSubtype ?? item.prescription.prescriberIssueSubtype
                      )}`
                    : ""}
                  {item.inventoryIssueSubtype || item.prescription.inventoryIssueSubtype
                    ? ` | inventory subtype ${formatInventorySubtypeLabel(
                        item.inventoryIssueSubtype ?? item.prescription.inventoryIssueSubtype
                      )}`
                    : ""}
                  {item.prescription.snoozedUntil ? ` | resume ${formatDateTime(item.prescription.snoozedUntil)}` : ""}
                </p>
                {settingsView ? <p className="mutedCopy">Effective timing: {formatEffectiveQueuePolicy(settingsView, item)}</p> : null}
                <p className="mutedCopy">{item.worklist.reasons.join(" | ")}</p>
              </div>
              {item.latestHandoff ? (
                <div className="handoffPanel">
                  <p className="eyebrow">Latest handoff</p>
                  <p className="handoffNote">{item.latestHandoff.note}</p>
                  <p className="mutedCopy">
                    {item.latestHandoff.previousOwner ?? "unassigned"} to {item.latestHandoff.nextOwner ?? "unassigned"} |{" "}
                    {formatDateTime(item.latestHandoff.occurredAt)}
                    {item.latestHandoff.acknowledgedAt
                      ? ` | acknowledged ${formatDateTime(item.latestHandoff.acknowledgedAt)}`
                      : " | not yet acknowledged"}
                  </p>
                </div>
              ) : null}
              {item.latestPatientResponse ? (
                <div className="handoffPanel">
                  <p className="eyebrow">Latest patient reply</p>
                  <p className="handoffNote">{item.latestPatientResponse.message}</p>
                  <p className="mutedCopy">
                    Received {formatDateTime(item.latestPatientResponse.respondedAt)}
                    {item.worklist.patientResponseNeedsReview ? " | ready for pharmacist follow-up" : ""}
                  </p>
                </div>
              ) : null}
              {item.latestProviderResponse ? (
                <div className="handoffPanel">
                  <p className="eyebrow">Latest provider reply</p>
                  <p className="handoffNote">{item.latestProviderResponse.message}</p>
                  <p className="mutedCopy">
                    Received {formatDateTime(item.latestProviderResponse.respondedAt)} via{" "}
                    {formatSourceChannelLabel(item.latestProviderResponse.responseChannel)}
                    {item.worklist.providerResponseNeedsReview ? " | ready for pharmacist follow-up" : ""}
                  </p>
                  <p className="mutedCopy">From {item.latestProviderResponse.recipientAddress}</p>
                  {buildProviderReplyReviewSummary(item) ? (
                    <p className="mutedCopy">{buildProviderReplyReviewSummary(item)}</p>
                  ) : null}
                  {item.worklist.providerResponseNeedsReview ? (
                    <form action={reviewProviderReplyAction} className="queueForm">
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
              {item.patientResponseFollowUp ? (
                <div className="handoffPanel">
                  <p className="eyebrow">Patient outreach</p>
                  <p className="mutedCopy">
                    Waiting since {formatDateTime(item.patientResponseFollowUp.waitingSince)} | reminders sent{" "}
                    {item.patientResponseFollowUp.reminderCount}
                  </p>
                  <p className="mutedCopy">
                    {item.patientResponseFollowUp.escalatedAt
                      ? `Escalated ${formatDateTime(item.patientResponseFollowUp.escalatedAt)}`
                      : item.patientResponseFollowUp.nextReminderAt
                        ? `Next reminder ${formatDateTime(item.patientResponseFollowUp.nextReminderAt)}`
                        : "No further automatic reminder scheduled"}
                  </p>
                </div>
              ) : null}
              {item.prescription.refillRequestStatus ? (
                <div className="handoffPanel">
                  <p className="eyebrow">Refill request</p>
                  <p className="handoffNote">
                    {item.prescription.refillRequestStatus === "requested"
                      ? `Requested qty ${item.prescription.refillRequestedQuantity ?? item.prescription.quantity}`
                      : `Reviewed refill request for qty ${item.prescription.refillRequestedQuantity ?? item.prescription.quantity}`}
                  </p>
                  <p className="mutedCopy">
                    Requested {formatDateTime(item.prescription.refillRequestedAt ?? item.prescription.createdAt)}
                    {item.prescription.refillReviewedAt
                      ? ` | reviewed ${formatDateTime(item.prescription.refillReviewedAt)} by ${item.prescription.refillReviewedBy ?? "team"}`
                      : " | waiting for pharmacist review"}
                  </p>
                  {item.prescription.refillRequestNote ? (
                    <p className="mutedCopy">{item.prescription.refillRequestNote}</p>
                  ) : null}
                </div>
              ) : null}
              {item.outreachResolution ?? item.prescription.outreachResolution ? (
                <div className="handoffPanel">
                  <p className="eyebrow">Outreach outcome</p>
                  <p className="handoffNote">
                    {formatOutreachResolutionLabel(item.outreachResolution?.resolution ?? item.prescription.outreachResolution)}
                  </p>
                  <p className="mutedCopy">
                    Resolved {formatDateTime(item.outreachResolution?.resolvedAt ?? item.prescription.outreachResolvedAt ?? item.prescription.createdAt)} by{" "}
                    {item.outreachResolution?.resolvedBy ?? item.prescription.outreachResolvedBy ?? "team"}
                    {item.outreachResolution?.channel ? ` via ${item.outreachResolution.channel}` : ""}
                  </p>
                  {(item.outreachResolution?.note ?? item.prescription.outreachResolutionNote) ? (
                    <p className="mutedCopy">{item.outreachResolution?.note ?? item.prescription.outreachResolutionNote}</p>
                  ) : null}
                </div>
              ) : null}
              {item.insuranceResolution ?? item.prescription.insuranceResolution ? (
                <div className="handoffPanel">
                  <p className="eyebrow">Coverage outcome</p>
                  <p className="handoffNote">
                    {formatInsuranceResolutionLabel(
                      item.insuranceResolution?.resolution ?? item.prescription.insuranceResolution
                    )}
                  </p>
                  <p className="mutedCopy">
                    Resolved{" "}
                    {formatDateTime(
                      item.insuranceResolution?.resolvedAt ?? item.prescription.insuranceResolvedAt ?? item.prescription.createdAt
                    )}{" "}
                    by {item.insuranceResolution?.resolvedBy ?? item.prescription.insuranceResolvedBy ?? "team"}
                    {item.insuranceResolution?.channel ? ` via ${item.insuranceResolution.channel}` : ""}
                  </p>
                  {(item.insuranceResolution?.note ?? item.prescription.insuranceResolutionNote) ? (
                    <p className="mutedCopy">
                      {item.insuranceResolution?.note ?? item.prescription.insuranceResolutionNote}
                    </p>
                  ) : null}
                </div>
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
                    Prescriber subtype:{" "}
                    {formatPrescriberSubtypeLabel(
                      item.prescriberIssueSubtype ?? item.prescription.prescriberIssueSubtype
                    )}
                  </p>
                  {buildLatestPrescriberOutreachSummary(item) ? (
                    <p className="mutedCopy">
                      Latest outreach: {buildLatestPrescriberOutreachSummary(item)}
                    </p>
                  ) : null}
                  {item.recentPrescriberOutreachAttempts?.[0]?.note ? (
                    <p className="mutedCopy">{item.recentPrescriberOutreachAttempts[0].note}</p>
                  ) : null}
                  {item.latestProviderResponse ? (
                    <p className="mutedCopy">
                      Latest provider reply: {formatDateTime(item.latestProviderResponse.respondedAt)} |{" "}
                      {item.latestProviderResponse.recipientAddress}
                    </p>
                  ) : null}
                  {item.providerLifecycle ? (
                    <div className="timeline">
                      {item.providerLifecycle.intakeSentAt ? (
                        <article className="timelineItem">
                          <h2>Link sent</h2>
                          <p>
                            {formatDateTime(item.providerLifecycle.intakeSentAt)}
                            {item.providerLifecycle.intakeSourceChannel
                              ? ` | ${formatSourceChannelLabel(item.providerLifecycle.intakeSourceChannel)}`
                              : ""}
                          </p>
                        </article>
                      ) : null}
                      {item.providerLifecycle.clarificationRequestedAt ? (
                        <article className="timelineItem">
                          <h2>Question sent</h2>
                          <p>
                            {formatDateTime(item.providerLifecycle.clarificationRequestedAt)}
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
                            {formatDateTime(item.providerLifecycle.latestReplyReceivedAt)}
                            {item.providerLifecycle.latestReplyChannel
                              ? ` | ${formatSourceChannelLabel(item.providerLifecycle.latestReplyChannel)}`
                              : ""}
                          </p>
                        </article>
                      ) : null}
                      {item.providerLifecycle.latestReviewResolvedAt ? (
                        <article className="timelineItem">
                          <h2>Reply reviewed</h2>
                          <p>
                            {formatDateTime(item.providerLifecycle.latestReviewResolvedAt)}
                            {item.providerLifecycle.latestReviewResolvedBy
                              ? ` | ${item.providerLifecycle.latestReviewResolvedBy}`
                              : ""}
                            {item.providerLifecycle.latestReviewOutcome
                              ? ` | ${formatPrescriberResolutionLabel(item.providerLifecycle.latestReviewOutcome)}`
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
                <div className="handoffPanel">
                  <p className="eyebrow">Prescriber outcome</p>
                  <p className="handoffNote">
                    {formatPrescriberResolutionLabel(
                      item.prescriberResolution?.resolution ?? item.prescription.prescriberResolution
                    )}
                  </p>
                  <p className="mutedCopy">
                    Resolved{" "}
                    {formatDateTime(
                      item.prescriberResolution?.resolvedAt ?? item.prescription.prescriberResolvedAt ?? item.prescription.createdAt
                    )}{" "}
                    by {item.prescriberResolution?.resolvedBy ?? item.prescription.prescriberResolvedBy ?? "team"}
                    {item.prescriberResolution?.channel ? ` via ${item.prescriberResolution.channel}` : ""}
                  </p>
                  {(item.prescriberResolution?.note ?? item.prescription.prescriberResolutionNote) ? (
                    <p className="mutedCopy">
                      {item.prescriberResolution?.note ?? item.prescription.prescriberResolutionNote}
                    </p>
                  ) : null}
                </div>
              ) : null}
              {(item.recentPrescriberOutreachAttempts?.length ?? 0) > 0 ? (
                <div className="handoffPanel">
                  <p className="eyebrow">Recent prescriber outreach</p>
                  {item.recentPrescriberOutreachAttempts?.map((attempt) => (
                    <p className="mutedCopy" key={`${item.prescription.id}-${attempt.attemptedAt}-${attempt.channel}-prescriber`}>
                      {formatDateTime(attempt.attemptedAt)} | {attempt.channel} | {attempt.attemptedBy} | {attempt.note}
                    </p>
                  ))}
                </div>
              ) : null}
              {item.inventoryResolution ?? item.prescription.inventoryResolution ? (
                <div className="handoffPanel">
                  <p className="eyebrow">Inventory outcome</p>
                  <p className="handoffNote">
                    {formatInventoryResolutionLabel(
                      item.inventoryResolution?.resolution ?? item.prescription.inventoryResolution
                    )}
                  </p>
                  <p className="mutedCopy">
                    Resolved{" "}
                    {formatDateTime(
                      item.inventoryResolution?.resolvedAt ?? item.prescription.inventoryResolvedAt ?? item.prescription.createdAt
                    )}{" "}
                    by {item.inventoryResolution?.resolvedBy ?? item.prescription.inventoryResolvedBy ?? "team"}
                    {item.inventoryResolution?.channel ? ` via ${item.inventoryResolution.channel}` : ""}
                  </p>
                  {(item.inventoryResolution?.note ?? item.prescription.inventoryResolutionNote) ? (
                    <p className="mutedCopy">
                      {item.inventoryResolution?.note ?? item.prescription.inventoryResolutionNote}
                    </p>
                  ) : null}
                </div>
              ) : null}
              {(item.recentSupplierOutreachAttempts?.length ?? 0) > 0 ? (
                <div className="handoffPanel">
                  <p className="eyebrow">Recent supplier outreach</p>
                  {item.recentSupplierOutreachAttempts?.map((attempt) => (
                    <p className="mutedCopy" key={`${item.prescription.id}-${attempt.attemptedAt}-${attempt.channel}-supplier`}>
                      {formatDateTime(attempt.attemptedAt)} | {attempt.channel} | {attempt.attemptedBy} | {attempt.note}
                    </p>
                  ))}
                </div>
              ) : null}
              {item.schedulingFulfillmentResolution ?? item.prescription.schedulingFulfillmentResolution ? (
                <div className="handoffPanel">
                  <p className="eyebrow">Scheduling outcome</p>
                  <p className="handoffNote">
                    {formatSchedulingFulfillmentResolutionLabel(
                      item.schedulingFulfillmentResolution?.resolution ?? item.prescription.schedulingFulfillmentResolution
                    )}
                  </p>
                  <p className="mutedCopy">
                    Resolved{" "}
                    {formatDateTime(
                      item.schedulingFulfillmentResolution?.resolvedAt ??
                        item.prescription.schedulingFulfillmentResolvedAt ??
                        item.prescription.createdAt
                    )}{" "}
                    by {item.schedulingFulfillmentResolution?.resolvedBy ?? item.prescription.schedulingFulfillmentResolvedBy ?? "team"}
                    {item.schedulingFulfillmentResolution?.channel ? ` via ${item.schedulingFulfillmentResolution.channel}` : ""}
                  </p>
                  {(item.schedulingFulfillmentResolution?.note ?? item.prescription.schedulingFulfillmentResolutionNote) ? (
                    <p className="mutedCopy">
                      {item.schedulingFulfillmentResolution?.note ?? item.prescription.schedulingFulfillmentResolutionNote}
                    </p>
                  ) : null}
                </div>
              ) : null}
              {(item.recentSchedulingOutreachAttempts?.length ?? 0) > 0 ? (
                <div className="handoffPanel">
                  <p className="eyebrow">Recent scheduling outreach</p>
                  {item.recentSchedulingOutreachAttempts?.map((attempt) => (
                    <p className="mutedCopy" key={`${item.prescription.id}-${attempt.attemptedAt}-${attempt.channel}-scheduling`}>
                      {formatDateTime(attempt.attemptedAt)} | {attempt.channel} | {attempt.attemptedBy} | {attempt.note}
                    </p>
                  ))}
                </div>
              ) : null}
              {item.shipmentResolution ?? item.prescription.shipmentResolution ? (
                <div className="handoffPanel">
                  <p className="eyebrow">Shipment outcome</p>
                  <p className="handoffNote">
                    {formatShipmentResolutionLabel(item.shipmentResolution?.resolution ?? item.prescription.shipmentResolution)}
                  </p>
                  <p className="mutedCopy">
                    Resolved{" "}
                    {formatDateTime(item.shipmentResolution?.resolvedAt ?? item.prescription.shipmentResolvedAt ?? item.prescription.createdAt)}{" "}
                    by {item.shipmentResolution?.resolvedBy ?? item.prescription.shipmentResolvedBy ?? "team"}
                    {item.shipmentResolution?.channel ? ` via ${item.shipmentResolution.channel}` : ""}
                  </p>
                  {(item.shipmentResolution?.note ?? item.prescription.shipmentResolutionNote) ? (
                    <p className="mutedCopy">{item.shipmentResolution?.note ?? item.prescription.shipmentResolutionNote}</p>
                  ) : null}
                </div>
              ) : null}
              {item.prescription.shipmentProgress ? (
                <div className="handoffPanel">
                  <p className="eyebrow">Shipment progress</p>
                  <p className="handoffNote">{formatShipmentProgressLabel(item.prescription.shipmentProgress)}</p>
                  <p className="mutedCopy">
                    Updated{" "}
                    {formatDateTime(
                      item.prescription.shipmentProgressUpdatedAt ??
                        item.prescription.shippedAt ??
                        item.prescription.createdAt
                    )}
                    {item.prescription.deliveredAt ? ` | delivered ${formatDateTime(item.prescription.deliveredAt)}` : ""}
                  </p>
                </div>
              ) : null}
              {(item.recentCarrierOutreachAttempts?.length ?? 0) > 0 ? (
                <div className="handoffPanel">
                  <p className="eyebrow">Recent carrier outreach</p>
                  {item.recentCarrierOutreachAttempts?.map((attempt) => (
                    <p className="mutedCopy" key={`${item.prescription.id}-${attempt.attemptedAt}-${attempt.channel}-carrier`}>
                      {formatDateTime(attempt.attemptedAt)} | {attempt.channel} | {attempt.attemptedBy} | {attempt.note}
                    </p>
                  ))}
                </div>
              ) : null}
              {(item.recentPayerOutreachAttempts?.length ?? 0) > 0 ? (
                <div className="handoffPanel">
                  <p className="eyebrow">Recent payer outreach</p>
                  {item.recentPayerOutreachAttempts?.map((attempt) => (
                    <p className="mutedCopy" key={`${item.prescription.id}-${attempt.attemptedAt}-${attempt.channel}-payer`}>
                      {formatDateTime(attempt.attemptedAt)} | {attempt.channel} | {attempt.attemptedBy} | {attempt.note}
                    </p>
                  ))}
                </div>
              ) : null}
              {(item.recentOutreachAttempts?.length ?? 0) > 0 ? (
                <div className="handoffPanel">
                  <p className="eyebrow">Recent outreach attempts</p>
                  {item.recentOutreachAttempts?.map((attempt) => (
                    <p className="mutedCopy" key={`${item.prescription.id}-${attempt.attemptedAt}-${attempt.channel}`}>
                      {formatDateTime(attempt.attemptedAt)} | {attempt.channel} | {attempt.attemptedBy} | {attempt.note}
                    </p>
                  ))}
                </div>
              ) : null}
              <p className="notesBlock">{item.prescription.notes}</p>
              {item.prescription.assignedPharmacistUsername === session.username ? (
                <form action={unassignPrescription} className="queueForm">
                  <input type="hidden" name="prescriptionId" value={item.prescription.id} />
                  <button type="submit" className="secondary">Release ownership</button>
                </form>
              ) : canManagePrescription(session.role, session.username, item.prescription.assignedPharmacistUsername) ? (
                <form action={assignPrescriptionToMe} className="queueForm">
                  <input type="hidden" name="prescriptionId" value={item.prescription.id} />
                  {item.prescription.assignedPharmacistUsername ? (
                    <label>
                      Handoff note
                      <textarea
                        name="reassignmentNote"
                        rows={2}
                        required
                        placeholder="Required when reassigning claimed work."
                      />
                    </label>
                  ) : null}
                  <button type="submit" className="secondary">
                    {item.prescription.assignedPharmacistUsername ? "Reassign to me" : "Claim prescription"}
                  </button>
                </form>
              ) : (
                <p className="mutedCopy">
                  Claimed by {item.prescription.assignedPharmacistUsername}. You can view this prescription, but only the owner or an admin can change its status.
                </p>
              )}
              {canUpdatePrescriptionStatus &&
              canManagePrescription(session.role, session.username, item.prescription.assignedPharmacistUsername) ? (
                <>
                  {item.prescription.refillRequestStatus === "requested" ? (
                    <form action={reviewRefillRequestAction} className="queueForm">
                      <input type="hidden" name="prescriptionId" value={item.prescription.id} />
                      <button type="submit" className="secondary">Mark refill reviewed</button>
                    </form>
                  ) : null}
                  {item.prescription.status === "shipped" ? (
                    <form action={updateShipmentProgressAction} className="queueForm">
                      <input type="hidden" name="prescriptionId" value={item.prescription.id} />
                      <label>
                        Shipment progress
                        <select
                          name="shipmentProgress"
                          defaultValue={item.prescription.shipmentProgress ?? "label_created"}
                        >
                          <option value="label_created">label created</option>
                          <option value="in_transit">in transit</option>
                          <option value="out_for_delivery">out for delivery</option>
                          <option value="delivered">delivered</option>
                        </select>
                      </label>
                      <label>
                        Shipment update note
                        <textarea
                          name="note"
                          rows={2}
                          placeholder="Optional delivery note for the patient timeline."
                        />
                      </label>
                      <button type="submit" className="secondary">Save shipment progress</button>
                    </form>
                  ) : null}
                  {(item.prescription.workflowStateReason === "patient_response" || item.patientResponseFollowUp) ? (
                    <>
                      <form action={logOutreachAttemptAction} className="queueForm">
                        <input type="hidden" name="prescriptionId" value={item.prescription.id} />
                        <label>
                          Outreach channel
                          <select name="channel" defaultValue="phone">
                            {outreachChannelOptions.map((channel) => (
                              <option key={`${item.prescription.id}-${channel}`} value={channel}>
                                {channel}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Attempt note
                          <textarea
                            name="note"
                            rows={2}
                            placeholder="Example: Called patient and left a voicemail with callback instructions."
                          />
                        </label>
                        <button type="submit" className="secondary">Log outreach attempt</button>
                      </form>
                      <form action={resolveOutreachAction} className="queueForm">
                        <input type="hidden" name="prescriptionId" value={item.prescription.id} />
                        <label>
                          Outreach outcome
                          <select name="resolution" defaultValue="closed_alternate_channel">
                            {outreachResolutionOptions.map((option) => (
                              <option key={`${item.prescription.id}-${option.value}`} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Resolution channel
                          <select name="channel" defaultValue="phone">
                            {outreachChannelOptions.map((channel) => (
                              <option key={`${item.prescription.id}-resolution-${channel}`} value={channel}>
                                {channel}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Resolution note
                          <textarea
                            name="note"
                            rows={2}
                            placeholder="Describe how the outreach was concluded."
                          />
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
                      <form action={logPayerOutreachAttemptAction} className="queueForm">
                        <input type="hidden" name="prescriptionId" value={item.prescription.id} />
                        <label>
                          Insurance subtype
                          <select
                            name="insuranceIssueSubtype"
                            defaultValue={item.insuranceIssueSubtype ?? item.prescription.insuranceIssueSubtype ?? "prior_authorization"}
                          >
                            {insuranceIssueSubtypeOptions.map((option) => (
                              <option key={`${item.prescription.id}-insurance-${option.value}`} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Payer channel
                          <select name="channel" defaultValue="phone">
                            {payerOutreachChannelOptions.map((channel) => (
                              <option key={`${item.prescription.id}-payer-${channel}`} value={channel}>
                                {channel}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Payer note
                          <textarea
                            name="note"
                            rows={2}
                            placeholder="Example: Spoke with plan rep and submitted prior auth reference number."
                          />
                        </label>
                        <button type="submit" className="secondary">Log payer outreach</button>
                      </form>
                      <form action={resolveInsuranceAction} className="queueForm">
                        <input type="hidden" name="prescriptionId" value={item.prescription.id} />
                        <label>
                          Insurance subtype
                          <select
                            name="insuranceIssueSubtype"
                            defaultValue={item.insuranceIssueSubtype ?? item.prescription.insuranceIssueSubtype ?? "prior_authorization"}
                          >
                            {insuranceIssueSubtypeOptions.map((option) => (
                              <option key={`${item.prescription.id}-insurance-resolution-${option.value}`} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Coverage outcome
                          <select name="resolution" defaultValue="approved_by_payer">
                            {insuranceResolutionOptions.map((option) => (
                              <option key={`${item.prescription.id}-coverage-${option.value}`} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Resolution channel
                          <select name="channel" defaultValue="portal">
                            {payerOutreachChannelOptions.map((channel) => (
                              <option key={`${item.prescription.id}-coverage-channel-${channel}`} value={channel}>
                                {channel}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Coverage note
                          <textarea
                            name="note"
                            rows={2}
                            placeholder="Describe the payer outcome and what can happen next."
                          />
                        </label>
                        <label>
                          Patient-facing ask
                          <textarea
                            name="patientFacingAsk"
                            rows={2}
                            placeholder={buildPatientAskPlaceholder("insurance")}
                          />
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
                      <form action={logPrescriberOutreachAttemptAction} className="queueForm">
                        <input type="hidden" name="prescriptionId" value={item.prescription.id} />
                        <label>
                          Prescriber subtype
                          <select
                            name="prescriberIssueSubtype"
                            defaultValue={item.prescriberIssueSubtype ?? item.prescription.prescriberIssueSubtype ?? "clarification_needed"}
                          >
                            {prescriberIssueSubtypeOptions.map((option) => (
                              <option key={`${item.prescription.id}-prescriber-${option.value}`} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Prescriber channel
                          <select name="channel" defaultValue="fax">
                            {prescriberOutreachChannelOptions.map((channel) => (
                              <option key={`${item.prescription.id}-prescriber-channel-${channel}`} value={channel}>
                                {channel}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Prescriber note
                          <textarea
                            name="note"
                            rows={2}
                            placeholder="Example: Faxed clarification request to prescriber office and documented callback number."
                          />
                        </label>
                        <button type="submit" className="secondary">Log prescriber outreach</button>
                      </form>
                      <form action={resolvePrescriberAction} className="queueForm">
                        <input type="hidden" name="prescriptionId" value={item.prescription.id} />
                        <label>
                          Prescriber subtype
                          <select
                            name="prescriberIssueSubtype"
                            defaultValue={item.prescriberIssueSubtype ?? item.prescription.prescriberIssueSubtype ?? "clarification_needed"}
                          >
                            {prescriberIssueSubtypeOptions.map((option) => (
                              <option key={`${item.prescription.id}-prescriber-resolution-${option.value}`} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Prescriber outcome
                          <select name="resolution" defaultValue="clarification_received">
                            {prescriberResolutionOptions.map((option) => (
                              <option key={`${item.prescription.id}-prescriber-outcome-${option.value}`} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Resolution channel
                          <select name="channel" defaultValue="fax">
                            {prescriberOutreachChannelOptions.map((channel) => (
                              <option key={`${item.prescription.id}-prescriber-resolution-channel-${channel}`} value={channel}>
                                {channel}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Prescriber resolution note
                          <textarea
                            name="note"
                            rows={2}
                            placeholder="Describe the prescriber response and what can happen next."
                          />
                        </label>
                        <label>
                          Patient-facing ask
                          <textarea
                            name="patientFacingAsk"
                            rows={2}
                            placeholder={buildPatientAskPlaceholder("prescriber")}
                          />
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
                      <form action={logSupplierOutreachAttemptAction} className="queueForm">
                        <input type="hidden" name="prescriptionId" value={item.prescription.id} />
                        <label>
                          Inventory subtype
                          <select
                            name="inventoryIssueSubtype"
                            defaultValue={item.inventoryIssueSubtype ?? item.prescription.inventoryIssueSubtype ?? "manufacturer_backorder"}
                          >
                            {inventoryIssueSubtypeOptions.map((option) => (
                              <option key={`${item.prescription.id}-inventory-${option.value}`} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Supplier channel
                          <select name="channel" defaultValue="portal">
                            {supplierOutreachChannelOptions.map((channel) => (
                              <option key={`${item.prescription.id}-supplier-${channel}`} value={channel}>
                                {channel}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Supplier note
                          <textarea
                            name="note"
                            rows={2}
                            placeholder="Example: Confirmed wholesaler ETA and alternate NDC availability."
                          />
                        </label>
                        <button type="submit" className="secondary">Log supplier outreach</button>
                      </form>
                      <form action={resolveInventoryAction} className="queueForm">
                        <input type="hidden" name="prescriptionId" value={item.prescription.id} />
                        <label>
                          Inventory subtype
                          <select
                            name="inventoryIssueSubtype"
                            defaultValue={item.inventoryIssueSubtype ?? item.prescription.inventoryIssueSubtype ?? "manufacturer_backorder"}
                          >
                            {inventoryIssueSubtypeOptions.map((option) => (
                              <option key={`${item.prescription.id}-inventory-resolution-${option.value}`} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Inventory outcome
                          <select name="resolution" defaultValue="stock_confirmed">
                            {inventoryResolutionOptions.map((option) => (
                              <option key={`${item.prescription.id}-inventory-outcome-${option.value}`} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Resolution channel
                          <select name="channel" defaultValue="portal">
                            {supplierOutreachChannelOptions.map((channel) => (
                              <option key={`${item.prescription.id}-inventory-resolution-channel-${channel}`} value={channel}>
                                {channel}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Inventory resolution note
                          <textarea
                            name="note"
                            rows={2}
                            placeholder="Describe the stock outcome and next operational step."
                          />
                        </label>
                        <label>
                          Patient-facing ask
                          <textarea
                            name="patientFacingAsk"
                            rows={2}
                            placeholder={buildPatientAskPlaceholder("inventory")}
                          />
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
                      <form action={logSchedulingOutreachAttemptAction} className="queueForm">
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
                              <option key={`${item.prescription.id}-scheduling-${option.value}`} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Outreach channel
                          <select name="channel" defaultValue="courier">
                            {schedulingOutreachChannelOptions.map((channel) => (
                              <option key={`${item.prescription.id}-scheduling-channel-${channel}`} value={channel}>
                                {channel}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Scheduling note
                          <textarea
                            name="note"
                            rows={2}
                            placeholder="Example: Confirmed courier pickup window and patient availability."
                          />
                        </label>
                        <button type="submit" className="secondary">Log scheduling outreach</button>
                      </form>
                      <form action={resolveSchedulingFulfillmentAction} className="queueForm">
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
                              <option key={`${item.prescription.id}-scheduling-resolution-${option.value}`} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Scheduling outcome
                          <select name="resolution" defaultValue="delivery_scheduled">
                            {schedulingFulfillmentResolutionOptions.map((option) => (
                              <option key={`${item.prescription.id}-scheduling-outcome-${option.value}`} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Resolution channel
                          <select name="channel" defaultValue="courier">
                            {schedulingOutreachChannelOptions.map((channel) => (
                              <option key={`${item.prescription.id}-scheduling-resolution-channel-${channel}`} value={channel}>
                                {channel}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Scheduling resolution note
                          <textarea
                            name="note"
                            rows={2}
                            placeholder="Describe the confirmed delivery or pickup coordination outcome."
                          />
                        </label>
                        <label>
                          Patient-facing ask
                          <textarea
                            name="patientFacingAsk"
                            rows={2}
                            placeholder={buildPatientAskPlaceholder("scheduling")}
                          />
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
                      <form action={logCarrierOutreachAttemptAction} className="queueForm">
                        <input type="hidden" name="prescriptionId" value={item.prescription.id} />
                        <label>
                          Shipment subtype
                          <select
                            name="shipmentIssueSubtype"
                            defaultValue={item.shipmentIssueSubtype ?? item.prescription.shipmentIssueSubtype ?? "carrier_scan_missing"}
                          >
                            {shipmentIssueSubtypeOptions.map((option) => (
                              <option key={`${item.prescription.id}-shipment-${option.value}`} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Carrier channel
                          <select name="channel" defaultValue="carrier_portal">
                            {carrierOutreachChannelOptions.map((channel) => (
                              <option key={`${item.prescription.id}-carrier-channel-${channel}`} value={channel}>
                                {channel}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Carrier note
                          <textarea name="note" rows={2} placeholder="Example: Carrier portal shows failed delivery scan and redelivery request submitted." />
                        </label>
                        <button type="submit" className="secondary">Log carrier outreach</button>
                      </form>
                      <form action={resolveShipmentAction} className="queueForm">
                        <input type="hidden" name="prescriptionId" value={item.prescription.id} />
                        <label>
                          Shipment subtype
                          <select
                            name="shipmentIssueSubtype"
                            defaultValue={item.shipmentIssueSubtype ?? item.prescription.shipmentIssueSubtype ?? "carrier_scan_missing"}
                          >
                            {shipmentIssueSubtypeOptions.map((option) => (
                              <option key={`${item.prescription.id}-shipment-resolution-${option.value}`} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Shipment outcome
                          <select name="resolution" defaultValue="tracking_restored">
                            {shipmentResolutionOptions.map((option) => (
                              <option key={`${item.prescription.id}-shipment-outcome-${option.value}`} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Resolution channel
                          <select name="channel" defaultValue="carrier_portal">
                            {carrierOutreachChannelOptions.map((channel) => (
                              <option key={`${item.prescription.id}-shipment-resolution-channel-${channel}`} value={channel}>
                                {channel}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          Shipment resolution note
                          <textarea name="note" rows={2} placeholder="Describe the delivery recovery outcome and next operational step." />
                        </label>
                        <label>
                          Patient-facing ask
                          <textarea
                            name="patientFacingAsk"
                            rows={2}
                            placeholder={buildPatientAskPlaceholder("shipment")}
                          />
                        </label>
                        <button type="submit" className="secondary">Save shipment outcome</button>
                      </form>
                    </>
                  ) : null}
                  <PharmacistWorkflowForm prescription={item.prescription} />
                  <PharmacistStatusForm prescription={item.prescription} />
                </>
              ) : (
                <p className="mutedCopy">
                  {canUpdatePrescriptionStatus
                    ? "Status updates are locked because this prescription is assigned to another pharmacist."
                    : "Status updates are disabled for this account."}
                </p>
              )}
            </article>
          ))
        ) : (
          <article className="panel queueCard">
            <h2>No prescriptions in this view</h2>
            <p className="mutedCopy">
              Submit an intake request or switch ownership, handoff, and worklist filters to see active work.
            </p>
          </article>
        )}
      </section>

      <section className="panel">
        <p className="eyebrow">Operational Inbox</p>
        <h2>Handoffs and reply alerts sent to your inbox</h2>
        <p className="mutedCopy">
          {unreadOperationalAlerts.length > 0
            ? `${unreadOperationalAlerts.length} unread operational alert${unreadOperationalAlerts.length === 1 ? "" : "s"} still need attention.`
            : "All active handoff, patient-reply, and provider-reply alerts have been opened or cleared."}
        </p>
        <div className="filterRow">
          <a
            href={buildPharmacistHref(dashboardQuery, { alertView: "all" })}
            className={alertView === "all" ? "filterChip activeChip" : "filterChip"}
          >
            All alerts ({operationalAlerts.length})
          </a>
          <a
            href={buildPharmacistHref(dashboardQuery, { alertView: "unread" })}
            className={alertView === "unread" ? "filterChip activeChip" : "filterChip"}
          >
            Unread only ({unreadOperationalAlerts.length})
          </a>
        </div>
        <div className="timeline">
          {!canViewNotifications ? (
            <article className="timelineItem">
              <h2>Alert access disabled</h2>
              <p>An admin needs to grant the notifications:view permission for this account.</p>
            </article>
          ) : visibleOperationalAlerts.length > 0 ? (
            visibleOperationalAlerts.map((notification) => (
              <article
                className={`timelineItem handoffAlertItem${notification.readAt ? " readAlertItem" : " unreadAlertItem"}`}
                key={`internal-${notification.id}`}
              >
                <p className="eyebrow">{formatOperationalAlertLabel(notification)}</p>
                <p className="handoffNote">{notification.message}</p>
                <p>
                  channel: {notification.channel} | status: {notification.status}
                </p>
                <p>
                  prescription: {notification.relatedPrescriptionId ?? "unknown"} | recipient: {notification.recipientAddress}
                </p>
                <p>
                  delivered: {notification.deliveredAt ? new Date(notification.deliveredAt).toLocaleString() : "pending"}
                </p>
                <p className="mutedCopy">
                  {notification.readAt
                    ? `Opened ${new Date(notification.readAt).toLocaleString()}`
                    : "Unread alert"}
                </p>
                <div className="alertActions">
                  <form action={openOperationalAlert}>
                    <input type="hidden" name="notificationId" value={notification.id} />
                    <input type="hidden" name="prescriptionId" value={notification.relatedPrescriptionId ?? ""} />
                    <input type="hidden" name="sourceEventType" value={notification.sourceEventType} />
                    <button type="submit" className="secondary alertLink">
                      {notification.sourceEventType === "prescription.patient_responded" ||
                      notification.sourceEventType === "prescription.provider_responded"
                        ? "Open prescription"
                        : "Open handoff"}
                    </button>
                  </form>
                  <form action={dismissInternalAlert}>
                    <input type="hidden" name="notificationId" value={notification.id} />
                    <button type="submit" className="secondary alertLink">Dismiss</button>
                  </form>
                </div>
              </article>
            ))
          ) : (
            <article className="timelineItem">
              <h2>{alertView === "unread" ? "No unread operational alerts" : "No operational alerts yet"}</h2>
              <p>
                {alertView === "unread"
                  ? "Unread handoff, patient-reply, and provider-reply alerts will appear here until they are opened or dismissed."
                  : "Reassigned prescriptions plus patient and provider replies will create direct operational alerts for the receiving pharmacist here."}
              </p>
            </article>
          )}
        </div>
      </section>

      <section className="panel">
        <p className="eyebrow">Audit Trail</p>
        <h2>Recent pharmacist actions</h2>
        <div className="timeline">
          {!canViewAudit ? (
            <article className="timelineItem">
              <h2>Audit access disabled</h2>
              <p>An admin needs to grant the audit:view permission for this account.</p>
            </article>
          ) : filteredAuditLog.length > 0 ? (
            filteredAuditLog.map((entry) => (
              <article className="timelineItem" key={entry.id}>
                <h2>{entry.action}</h2>
                <p>
                  {entry.actorId} | {entry.targetType} {entry.targetId}
                </p>
                <p>
                  {Object.entries(entry.details)
                    .map(([key, value]) => `${key}: ${value}`)
                    .join(" | ")}
                </p>
                <p>{new Date(entry.createdAt).toLocaleString()}</p>
              </article>
            ))
          ) : (
            <article className="timelineItem">
              <h2>No matching audit events</h2>
              <p>Try clearing the history filters or add notes during future status changes.</p>
            </article>
          )}
        </div>
      </section>

      <section className="panel">
        <p className="eyebrow">Ownership Changes</p>
        <h2>Recent claim and handoff activity</h2>
        <div className="timeline">
          {!canViewAudit ? (
            <article className="timelineItem">
              <h2>Ownership history disabled</h2>
              <p>An admin needs to grant the audit:view permission for this account.</p>
            </article>
          ) : ownershipAuditLog.length > 0 ? (
            ownershipAuditLog.map((entry) => (
              <article className="timelineItem" key={`ownership-${entry.id}`}>
                <h2>{entry.action}</h2>
                <p>
                  prescription {entry.targetId} | actor {entry.actorId}
                </p>
                <p>
                  previous owner: {entry.details.previousOwner ?? "unassigned"} | next owner: {entry.details.nextOwner ?? "unassigned"}
                </p>
                {entry.details.note ? <p className="handoffNote">{entry.details.note}</p> : null}
                <p>{new Date(entry.createdAt).toLocaleString()}</p>
              </article>
            ))
          ) : (
            <article className="timelineItem">
              <h2>No ownership changes yet</h2>
              <p>Claim, release, or reassign a prescription to see handoff history here.</p>
            </article>
          )}
        </div>
      </section>

      <section className="panel">
        <p className="eyebrow">Domain Events</p>
        <h2>Recent workflow events</h2>
        <div className="timeline">
          {!canViewEvents ? (
            <article className="timelineItem">
              <h2>Event access disabled</h2>
              <p>An admin needs to grant the events:view permission for this account.</p>
            </article>
          ) : filteredEvents.length > 0 ? (
            filteredEvents.map((event) => (
              <article className="timelineItem" key={event.id}>
                <h2>{event.eventType}</h2>
                <p>
                  {event.aggregateType} | {event.aggregateId}
                </p>
                <p>{JSON.stringify(event.payload)}</p>
                <p>{new Date(event.createdAt).toLocaleString()}</p>
              </article>
            ))
          ) : (
            <article className="timelineItem">
              <h2>No matching workflow events</h2>
              <p>Try clearing the history filters or add more note-bearing status changes.</p>
            </article>
          )}
        </div>
      </section>

      <section className="panel">
        <p className="eyebrow">Patient Notifications</p>
        <h2>What the patient saw</h2>
        <div className="timeline">
          {!canViewNotifications ? (
            <article className="timelineItem">
              <h2>Notification access disabled</h2>
              <p>An admin needs to grant the notifications:view permission for this account.</p>
            </article>
          ) : filteredNotifications.length > 0 ? (
            filteredNotifications.map((notification) => (
              <article className="timelineItem" key={notification.id}>
                <p className="eyebrow">Patient-facing preview</p>
                <p className="notesBlock">{notification.message}</p>
                <p>
                  channel: {notification.channel} | status: {notification.status}
                </p>
                <p>
                  Patient timeline moment: {new Date(getPatientTimelineTimestamp(notification)).toLocaleString()}
                </p>
                <p>
                  delivered: {notification.deliveredAt ? new Date(notification.deliveredAt).toLocaleString() : "pending"}
                </p>
              </article>
            ))
          ) : (
            <article className="timelineItem">
              <h2>No matching patient notifications</h2>
              <p>Prescription lifecycle notifications will appear here when patient-facing messages are generated.</p>
            </article>
          )}
        </div>
      </section>
    </main>
  );
}

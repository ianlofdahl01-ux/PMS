import type { PatientProfile, CreatePatientInput } from "./patient";
import type {
  InsuranceIssueSubtype,
  InsuranceResolution,
  InventoryIssueSubtype,
  InventoryResolution,
  OutreachChannel,
  OutreachResolution,
  PayerOutreachChannel,
  PrescriberIssueSubtype,
  PrescriberOutreachChannel,
  PrescriberResolution,
  ShipmentIssueSubtype,
  ShipmentResolution,
  CarrierOutreachChannel,
  SchedulingFulfillmentIssueSubtype,
  SchedulingFulfillmentResolution,
  SchedulingOutreachChannel,
  SupplierOutreachChannel,
  PrescriptionRecord,
  PrescriptionSourceMetadata
} from "./prescription";

export type PrescriptionSourceMetadataInput = Omit<PrescriptionSourceMetadata, "receivedAt"> & {
  receivedAt?: string;
};

export type CreateIntakeSubmissionInput = CreatePatientInput & {
  medicationName: string;
  quantity: number;
  prescriptionNotes: string;
  sourceMetadata?: PrescriptionSourceMetadataInput;
};

export type IntakeSubmissionResult = {
  patient: PatientProfile;
  prescription: PrescriptionRecord;
};

export type CreatePrescriberIntakeSubmissionInput = Omit<CreateIntakeSubmissionInput, "sourceMetadata"> & {
  sourceMetadata: PrescriptionSourceMetadataInput & {
    originatorRole: "prescriber";
  };
};

export type PrescriptionHandoffSummary = {
  occurredAt: string;
  previousOwner?: string;
  nextOwner?: string;
  note: string;
  acknowledgedAt?: string;
  acknowledgedBy?: string;
};

export type PharmacistWorklistAgingBucket = "on_track" | "due_soon" | "overdue";

export type PharmacistWorklistPriority = "low" | "medium" | "high" | "critical";

export type PharmacistWorklistInsight = {
  currentStageStartedAt: string;
  currentStageAgeHours: number;
  slaTargetHours?: number;
  dueAt?: string;
  minutesUntilDue?: number;
  agingBucket: PharmacistWorklistAgingBucket;
  priority: PharmacistWorklistPriority;
  priorityScore: number;
  executionBucket: "active" | "watch";
  awaitingExternalResponse: boolean;
  patientResponseNeedsReview: boolean;
  providerResponseNeedsReview: boolean;
  reasons: string[];
};

export type PatientResponseSummary = {
  respondedAt: string;
  message: string;
};

export type ProviderResponseSummary = {
  respondedAt: string;
  recipientAddress: string;
  message: string;
  responseChannel: PrescriptionSourceMetadata["sourceChannel"];
};

export type ProviderLifecycleSummary = {
  intakeSentAt?: string;
  intakeSourceChannel?: PrescriptionSourceMetadata["sourceChannel"];
  clarificationRequestedAt?: string;
  clarificationRequestedBy?: string;
  latestReplyReceivedAt?: string;
  latestReplyChannel?: PrescriptionSourceMetadata["sourceChannel"];
  latestReviewResolvedAt?: string;
  latestReviewResolvedBy?: string;
  latestReviewOutcome?: PrescriberResolution;
};

export type PatientResponseFollowUpSummary = {
  waitingSince: string;
  waitingAgeHours: number;
  reminderCount: number;
  lastReminderAt?: string;
  nextReminderAt?: string;
  escalatedAt?: string;
};

export type OutreachAttemptSummary = {
  attemptedAt: string;
  channel: OutreachChannel;
  note: string;
  attemptedBy: string;
};

export type OutreachResolutionSummary = {
  resolution: OutreachResolution;
  resolvedAt: string;
  resolvedBy: string;
  note?: string;
  channel?: OutreachChannel;
};

export type PayerOutreachAttemptSummary = {
  attemptedAt: string;
  channel: PayerOutreachChannel;
  note: string;
  attemptedBy: string;
};

export type InsuranceResolutionSummary = {
  resolution: InsuranceResolution;
  resolvedAt: string;
  resolvedBy: string;
  note?: string;
  channel?: PayerOutreachChannel;
};

export type PrescriberOutreachAttemptSummary = {
  attemptedAt: string;
  channel: PrescriberOutreachChannel;
  note: string;
  attemptedBy: string;
};

export type PrescriberResolutionSummary = {
  resolution: PrescriberResolution;
  resolvedAt: string;
  resolvedBy: string;
  note?: string;
  channel?: PrescriberOutreachChannel;
};

export type SupplierOutreachAttemptSummary = {
  attemptedAt: string;
  channel: SupplierOutreachChannel;
  note: string;
  attemptedBy: string;
};

export type InventoryResolutionSummary = {
  resolution: InventoryResolution;
  resolvedAt: string;
  resolvedBy: string;
  note?: string;
  channel?: SupplierOutreachChannel;
};

export type SchedulingOutreachAttemptSummary = {
  attemptedAt: string;
  channel: SchedulingOutreachChannel;
  note: string;
  attemptedBy: string;
};

export type SchedulingFulfillmentResolutionSummary = {
  resolution: SchedulingFulfillmentResolution;
  resolvedAt: string;
  resolvedBy: string;
  note?: string;
  channel?: SchedulingOutreachChannel;
};

export type CarrierOutreachAttemptSummary = {
  attemptedAt: string;
  channel: CarrierOutreachChannel;
  note: string;
  attemptedBy: string;
};

export type ShipmentResolutionSummary = {
  resolution: ShipmentResolution;
  resolvedAt: string;
  resolvedBy: string;
  note?: string;
  channel?: CarrierOutreachChannel;
};

export type PharmacistQueueItem = {
  prescription: PrescriptionRecord;
  patient: PatientProfile;
  latestHandoff?: PrescriptionHandoffSummary;
  latestPatientResponse?: PatientResponseSummary;
  latestProviderResponse?: ProviderResponseSummary;
  providerLifecycle?: ProviderLifecycleSummary;
  patientResponseFollowUp?: PatientResponseFollowUpSummary;
  insuranceIssueSubtype?: InsuranceIssueSubtype;
  recentPayerOutreachAttempts: PayerOutreachAttemptSummary[];
  insuranceResolution?: InsuranceResolutionSummary;
  prescriberIssueSubtype?: PrescriberIssueSubtype;
  recentPrescriberOutreachAttempts: PrescriberOutreachAttemptSummary[];
  prescriberResolution?: PrescriberResolutionSummary;
  inventoryIssueSubtype?: InventoryIssueSubtype;
  recentSupplierOutreachAttempts: SupplierOutreachAttemptSummary[];
  inventoryResolution?: InventoryResolutionSummary;
  schedulingFulfillmentIssueSubtype?: SchedulingFulfillmentIssueSubtype;
  recentSchedulingOutreachAttempts: SchedulingOutreachAttemptSummary[];
  schedulingFulfillmentResolution?: SchedulingFulfillmentResolutionSummary;
  shipmentIssueSubtype?: ShipmentIssueSubtype;
  recentCarrierOutreachAttempts: CarrierOutreachAttemptSummary[];
  shipmentResolution?: ShipmentResolutionSummary;
  recentOutreachAttempts: OutreachAttemptSummary[];
  outreachResolution?: OutreachResolutionSummary;
  worklist: PharmacistWorklistInsight;
};

export type OperationalExceptionFamily =
  | "insurance"
  | "prescriber"
  | "inventory"
  | "scheduling"
  | "shipment"
  | "outreach"
  | "patient_response";

export type OperationalAnalyticsFamilySummary = {
  family: OperationalExceptionFamily;
  label: string;
  totalOpen: number;
  pending: number;
  inProgress: number;
  paused: number;
  blocked: number;
  awaitingExternalCount: number;
  patientActionRequiredCount: number;
  resolvedLast7Days: number;
  resolvedPrevious7Days: number;
  newLast7Days: number;
  newPrevious7Days: number;
  netChangeLast7Days: number;
  resolutionDelta: number;
  intakeDelta: number;
  healthSignal: "improving" | "steady" | "watch" | "worsening";
  oldestOpenAgeHours?: number;
};

export type OperationalAnalyticsBacklogItem = {
  prescriptionId: string;
  patientName: string;
  medicationName: string;
  owner?: string;
  status: string;
  workflowState: string;
  workflowReason?: string;
  ageHours: number;
  priority: PharmacistWorklistPriority;
  agingBucket: PharmacistWorklistAgingBucket;
};

export type OperationalAnalyticsTrendPoint = {
  date: string;
  opened: number;
  resolved: number;
  outreachAttempts: number;
  escalated: number;
};

export type OperationalAnalyticsTrend = {
  family: OperationalExceptionFamily;
  label: string;
  openedLast7Days: number;
  resolvedLast7Days: number;
  outreachAttemptsLast7Days: number;
  escalatedLast7Days: number;
  openedPrevious7Days: number;
  resolvedPrevious7Days: number;
  netChangeLast7Days: number;
  netChangePrevious7Days: number;
  healthSignal: "improving" | "steady" | "watch" | "worsening";
  points: OperationalAnalyticsTrendPoint[];
};

export type OperationalAnalyticsHotspot = {
  family: OperationalExceptionFamily;
  label: string;
  count: number;
};

export type OperationalAnalyticsOwnerHotspot = {
  owner: string;
  activeCount: number;
  blockedCount: number;
  overdueCount: number;
  patientReplyCount: number;
};

export type OperationalAlertHealthSignal = "watch" | "worsening";

export type OperationalAnalyticsAlertThresholds = {
  blockedBacklogCount: number;
  shipmentHealthMinimumOpenCount: number;
  shipmentHealthSignals: OperationalAlertHealthSignal[];
  ownerOverloadActiveCount: number;
  ownerOverloadBlockedCount: number;
  ownerOverloadOverdueCount: number;
  ownerOverloadPatientReplyCount: number;
};

export type UpdateOperationalAnalyticsThresholdsInput = OperationalAnalyticsAlertThresholds;

export type OperationalStageSlaHours = {
  received: number;
  underReview: number;
  paymentPending: number;
  readyForFulfillment: number;
};

export type OperationalEscalationPolicy = {
  staleBlockedHours: number;
  stalePausedHours: number;
};

export type PatientResponseAutomationPolicy = {
  reminderIntervalHours: number;
  escalationHours: number;
  maxReminders: number;
};

export type OperationalExceptionFamilyPolicy = {
  stageSlaHours: OperationalStageSlaHours;
  escalationPolicy: OperationalEscalationPolicy;
  patientResponseAutomation: PatientResponseAutomationPolicy;
};

export type OperationalWorkflowFamilyPolicies = Record<
  OperationalExceptionFamily,
  OperationalExceptionFamilyPolicy
>;

export type OperationalWorkflowPolicy = {
  stageSlaHours: OperationalStageSlaHours;
  escalationPolicy: OperationalEscalationPolicy;
  patientResponseAutomation: PatientResponseAutomationPolicy;
  familyPolicies: OperationalWorkflowFamilyPolicies;
};

export type UpdateOperationalWorkflowPolicyInput = OperationalWorkflowPolicy;

export type OperationalSettingsRecord = {
  analyticsAlertThresholds: OperationalAnalyticsAlertThresholds;
  workflowPolicy: OperationalWorkflowPolicy;
  updatedAt: string;
  updatedBy?: string;
};

export type OperationalAnalytics = {
  generatedAt: string;
  summaryByFamily: OperationalAnalyticsFamilySummary[];
  backlog: {
    blockedCount: number;
    pausedCount: number;
    shipmentExceptionCount: number;
    unownedActiveCount: number;
    overdueActiveCount: number;
    watchAwaitingExternalCount: number;
    oldestBlocked: OperationalAnalyticsBacklogItem[];
    oldestPaused: OperationalAnalyticsBacklogItem[];
    oldestShipmentExceptions: OperationalAnalyticsBacklogItem[];
  };
  trends: OperationalAnalyticsTrend[];
  hotspots: {
    exceptionReasons: OperationalAnalyticsHotspot[];
    pharmacists: OperationalAnalyticsOwnerHotspot[];
  };
};

export type OperationalAnalyticsThresholdView = {
  thresholds: OperationalAnalyticsAlertThresholds;
  generatedAt: string;
  updatedAt: string;
  updatedBy?: string;
};

export type OperationalSettingsView = {
  analyticsAlertThresholds: OperationalAnalyticsAlertThresholds;
  workflowPolicy: OperationalWorkflowPolicy;
  generatedAt: string;
  updatedAt: string;
  updatedBy?: string;
};

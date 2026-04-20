import type {
  CreateIntakeSubmissionInput,
  CreatePrescriberIntakeSubmissionInput,
  InsuranceIssueSubtype,
  InsuranceResolution,
  InventoryIssueSubtype,
  InventoryResolution,
  IntakeSubmissionResult,
  OutreachAttemptSummary,
  OutreachResolutionSummary,
  OutreachChannel,
  OutreachResolution,
  PayerOutreachAttemptSummary,
  PayerOutreachChannel,
  PrescriberIssueSubtype,
  PrescriberOutreachAttemptSummary,
  PrescriberOutreachChannel,
  PrescriberResolution,
  PrescriberResolutionSummary,
  CarrierOutreachAttemptSummary,
  CarrierOutreachChannel,
  SchedulingFulfillmentIssueSubtype,
  SchedulingFulfillmentResolution,
  SchedulingFulfillmentResolutionSummary,
  SchedulingOutreachAttemptSummary,
  SchedulingOutreachChannel,
  ShipmentIssueSubtype,
  ShipmentResolution,
  ShipmentResolutionSummary,
  SupplierOutreachAttemptSummary,
  SupplierOutreachChannel,
  InventoryResolutionSummary,
  PatientResponseFollowUpSummary,
  PatientResponseSummary,
  OperationalAnalytics,
  OperationalAnalyticsAlertThresholds,
  OperationalAnalyticsThresholdView,
  OperationalAnalyticsBacklogItem,
  OperationalAnalyticsFamilySummary,
  OperationalAnalyticsHotspot,
  OperationalAnalyticsOwnerHotspot,
  OperationalAnalyticsTrend,
  OperationalAnalyticsTrendPoint,
  OperationalExceptionFamily,
  OperationalExceptionFamilyPolicy,
  OperationalWorkflowPolicy,
  PharmacistQueueItem,
  InsuranceResolutionSummary,
  PharmacistWorklistAgingBucket,
  PharmacistWorklistInsight,
  PharmacistWorklistPriority,
  PatientPrescriptionTimelineEntry,
  ProviderResponseSummary,
  ProviderLifecycleSummary,
  ProviderPrescriptionStatusView,
  ProviderPrescriptionTimelineEntry,
  PrescriptionHandoffSummary,
  PrescriptionStatus,
  PrescriptionWorkflowReason,
  PrescriptionWorkflowState,
  PrescriptionStatusView,
  ShipmentProgress,
  AuditLogEntry,
  PrescriptionStatusHistoryEntry,
  DomainEvent
} from "../../../packages/shared-contracts/src";
import { verifyProviderAccessToken } from "../../../packages/config/src/auth";
import {
  createPatient,
  getPatient,
  updatePatientNotificationPreferences
} from "../../patient-service/src/service";
import {
  getPatientDelayCopy,
  getPatientCarrierOutreachChannelLabel,
  getPatientShipmentIssueSubtypeLabel,
  getPatientShipmentDelayDetail,
  getPatientShipmentProgressCopy,
  getPatientShipmentProgressLabel,
  getPatientShipmentResolutionLabel,
  getPatientWorkflowStateCopy,
  getPatientWorkflowUpdateTitle,
  patientStatusCopy
} from "../../../packages/shared-contracts/src";
import {
  getOperationalAnalyticsThresholdView as getOperationalAnalyticsThresholdViewFromSettings,
  getOperationalSettings,
  getOperationalSettingsView as getOperationalSettingsViewFromSettings
} from "../../operations-settings-service/src/service";
import {
  assignPrescription,
  createPrescription,
  getPrescription,
  listPrescriptions,
  updatePrescriptionRefillRequest,
  updatePrescriptionShipmentProgress,
  updatePrescriptionInsuranceResolution,
  updatePrescriptionInventoryResolution,
  updatePrescriptionShipmentResolution,
  updatePrescriptionSchedulingFulfillmentResolution,
  updatePrescriptionPrescriberResolution,
  updatePrescriptionOutreachResolution,
  updatePrescriptionStatus,
  updatePrescriptionWorkflow
} from "../../prescription-service/src/service";
import { listAuditEvents, recordAuditEvent } from "../../compliance-audit-service/src/service";
import { listDomainEvents, publishDomainEvent } from "../../event-service/src/service";
import { notifyActiveAdmins } from "../../notification-service/src/service";

export async function createIntakeSubmission(
  input: CreateIntakeSubmissionInput
): Promise<IntakeSubmissionResult> {
  const sourceMetadata = input.sourceMetadata
    ? {
        ...input.sourceMetadata,
        receivedAt: input.sourceMetadata.receivedAt ?? new Date().toISOString()
      }
    : undefined;

  const patient = await createPatient({
    firstName: input.firstName,
    lastName: input.lastName,
    email: input.email,
    phone: input.phone,
    dateOfBirth: input.dateOfBirth,
    insurancePayerName: input.insurancePayerName,
    insuranceMemberId: input.insuranceMemberId,
    insuranceGroupNumber: input.insuranceGroupNumber,
    notificationPreferences: input.notificationPreferences
  });

  const prescription = await createPrescription({
    patientId: patient.id,
    medicationName: input.medicationName,
    quantity: input.quantity,
    notes: input.prescriptionNotes,
    sourceMetadata
  });

  await publishDomainEvent({
    eventType: "prescription.created",
    aggregateType: "prescription",
    aggregateId: prescription.id,
    payload: {
      prescriptionId: prescription.id,
      patientId: patient.id,
      createdAt: prescription.createdAt
    }
  });

  if (prescription.sourceMetadata?.originatorRole === "prescriber") {
    await publishDomainEvent({
      eventType: "prescription.provider_received",
      aggregateType: "prescription",
      aggregateId: prescription.id,
      payload: {
        prescriptionId: prescription.id,
        patientId: patient.id,
        receivedAt: prescription.sourceMetadata.receivedAt,
        sourceChannel:
          prescription.sourceMetadata.sourceChannel === "patient_portal" ||
          prescription.sourceMetadata.sourceChannel === "paper"
            ? "other"
            : prescription.sourceMetadata.sourceChannel,
        sourceLabel: prescription.sourceMetadata.sourceLabel,
        externalReferenceId: prescription.sourceMetadata.externalReferenceId,
        prescriberName: prescription.sourceMetadata.prescriber?.prescriberName,
        practiceName: prescription.sourceMetadata.prescriber?.practiceName,
        npi: prescription.sourceMetadata.prescriber?.npi,
        prescriberEmail: prescription.sourceMetadata.prescriber?.email
      }
    });
  }

  return { patient, prescription };
}

export async function createPrescriberIntakeSubmission(
  input: CreatePrescriberIntakeSubmissionInput
): Promise<IntakeSubmissionResult> {
  return createIntakeSubmission({
    ...input,
    sourceMetadata: {
      ...input.sourceMetadata,
      originatorRole: "prescriber"
    }
  });
}

const stagePriorityWeightByStatus: Record<PrescriptionStatus, number> = {
  received: 18,
  under_review: 28,
  payment_pending: 34,
  ready_for_fulfillment: 42,
  shipped: 0
};

const externalResponseReasons = new Set<PrescriptionWorkflowReason>([
  "insurance_issue",
  "provider_question",
  "fulfillment_delay",
  "shipment_exception",
  "patient_response",
  "payment_outreach"
]);

const analyticsFamilyLabels: Record<OperationalExceptionFamily, string> = {
  insurance: "Insurance",
  prescriber: "Prescriber",
  inventory: "Inventory",
  scheduling: "Scheduling",
  shipment: "Shipment",
  outreach: "Outreach",
  patient_response: "Patient response"
};

function getExceptionFamilyFromReason(
  reason?: PrescriptionWorkflowReason
): OperationalExceptionFamily | undefined {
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

function getEffectiveWorkflowPolicy(
  workflowPolicy: OperationalWorkflowPolicy,
  family?: OperationalExceptionFamily
): OperationalExceptionFamilyPolicy {
  if (family) {
    return workflowPolicy.familyPolicies[family];
  }

  return {
    stageSlaHours: workflowPolicy.stageSlaHours,
    escalationPolicy: workflowPolicy.escalationPolicy,
    patientResponseAutomation: workflowPolicy.patientResponseAutomation
  };
}

function mapStageSlaHoursByStatus(
  stageSlaHours: OperationalExceptionFamilyPolicy["stageSlaHours"]
): Partial<Record<PrescriptionStatus, number>> {
  return {
    received: stageSlaHours.received,
    under_review: stageSlaHours.underReview,
    payment_pending: stageSlaHours.paymentPending,
    ready_for_fulfillment: stageSlaHours.readyForFulfillment
  };
}

export async function getPrescriptionStatus(prescriptionId: string) {
  return getPrescription(prescriptionId);
}

export async function getPharmacistQueue(status?: PrescriptionStatus): Promise<PharmacistQueueItem[]> {
  const prescriptions = await listPrescriptions(status);
  const [auditEntries, events, settings] = await Promise.all([listAuditEvents(), listDomainEvents(), getOperationalSettings()]);
  const workflowPolicy = settings.workflowPolicy;
  const queueItems = await Promise.all(
    prescriptions.map(async (prescription) => {
      const patient = await getPatient(prescription.patientId);

      if (!patient) {
        return null;
      }

      const latestHandoff = getLatestHandoffSummary(prescription.id, auditEntries);
      const latestPatientResponse = getLatestPatientResponseSummary(prescription.id, events);
      const latestProviderResponse = getLatestProviderResponseSummary(prescription.id, events);
      const recentPayerOutreachAttempts = getRecentPayerOutreachAttempts(prescription.id, events);
      const insuranceResolution = getInsuranceResolutionSummary(prescription, events);
      const recentPrescriberOutreachAttempts = getRecentPrescriberOutreachAttempts(prescription.id, events);
      const prescriberResolution = getPrescriberResolutionSummary(prescription, events);
      const providerLifecycle = getProviderLifecycleSummary(prescription.id, events, prescriberResolution);
      const recentSupplierOutreachAttempts = getRecentSupplierOutreachAttempts(prescription.id, events);
      const inventoryResolution = getInventoryResolutionSummary(prescription, events);
      const recentSchedulingOutreachAttempts = getRecentSchedulingOutreachAttempts(prescription.id, events);
      const schedulingFulfillmentResolution = getSchedulingFulfillmentResolutionSummary(prescription, events);
      const recentCarrierOutreachAttempts = getRecentCarrierOutreachAttempts(prescription.id, events);
      const shipmentResolution = getShipmentResolutionSummary(prescription, events);
      const recentOutreachAttempts = getRecentOutreachAttempts(prescription.id, events);
      const outreachResolution = getOutreachResolutionSummary(prescription, events);
      const exceptionFamily = getExceptionFamilyFromReason(prescription.workflowStateReason);
      const effectiveWorkflowPolicy = getEffectiveWorkflowPolicy(workflowPolicy, exceptionFamily);
      const patientResponseFollowUp = getPatientResponseFollowUpSummary(
        prescription,
        events,
        effectiveWorkflowPolicy.patientResponseAutomation
      );
      const worklist = buildWorklistInsight(
        prescription,
        latestHandoff,
        latestPatientResponse,
        latestProviderResponse,
        patientResponseFollowUp,
        insuranceResolution,
        prescriberResolution,
        inventoryResolution,
        schedulingFulfillmentResolution,
        shipmentResolution,
        outreachResolution,
        events,
        effectiveWorkflowPolicy
      );

      return {
        prescription,
        patient,
        worklist,
        recentPayerOutreachAttempts,
        recentPrescriberOutreachAttempts,
        recentSupplierOutreachAttempts,
        ...(prescription.insuranceIssueSubtype ? { insuranceIssueSubtype: prescription.insuranceIssueSubtype } : {}),
        ...(insuranceResolution ? { insuranceResolution } : {}),
        ...(prescription.prescriberIssueSubtype ? { prescriberIssueSubtype: prescription.prescriberIssueSubtype } : {}),
        ...(prescriberResolution ? { prescriberResolution } : {}),
        ...(prescription.inventoryIssueSubtype ? { inventoryIssueSubtype: prescription.inventoryIssueSubtype } : {}),
        ...(inventoryResolution ? { inventoryResolution } : {}),
        ...(prescription.schedulingFulfillmentIssueSubtype
          ? { schedulingFulfillmentIssueSubtype: prescription.schedulingFulfillmentIssueSubtype }
          : {}),
        recentSchedulingOutreachAttempts,
        ...(schedulingFulfillmentResolution ? { schedulingFulfillmentResolution } : {}),
        ...(prescription.shipmentIssueSubtype ? { shipmentIssueSubtype: prescription.shipmentIssueSubtype } : {}),
        recentCarrierOutreachAttempts,
        ...(shipmentResolution ? { shipmentResolution } : {}),
        ...(latestPatientResponse ? { latestPatientResponse } : {}),
        ...(latestProviderResponse ? { latestProviderResponse } : {}),
        ...(providerLifecycle ? { providerLifecycle } : {}),
        ...(patientResponseFollowUp ? { patientResponseFollowUp } : {}),
        recentOutreachAttempts,
        ...(prescription.outreachResolution && prescription.outreachResolvedAt && prescription.outreachResolvedBy
          ? {
              outreachResolution: {
                resolution: prescription.outreachResolution,
                resolvedAt: prescription.outreachResolvedAt,
                resolvedBy: prescription.outreachResolvedBy,
                note: prescription.outreachResolutionNote
              } satisfies OutreachResolutionSummary
            }
          : {}),
        ...(outreachResolution ? { outreachResolution } : {}),
        ...(latestHandoff ? { latestHandoff } : {})
      };
    })
  );

  return queueItems.filter((item): item is PharmacistQueueItem => item !== null);
}

function getLatestHandoffSummary(
  prescriptionId: string,
  auditEntries: AuditLogEntry[]
): PrescriptionHandoffSummary | undefined {
  const handoffEntry = auditEntries
    .filter(
      (entry) =>
        entry.targetId === prescriptionId &&
        entry.action === "prescription.reassigned" &&
        Boolean(entry.details.note?.trim())
    )
    .sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt))[0];

  if (!handoffEntry) {
    return undefined;
  }

  const acknowledgment = auditEntries
    .filter(
      (entry) =>
        entry.targetId === prescriptionId &&
        entry.action === "prescription.handoff_acknowledged" &&
        Date.parse(entry.createdAt) >= Date.parse(handoffEntry.createdAt)
    )
    .sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt))[0];

  return {
    occurredAt: handoffEntry.createdAt,
    previousOwner: handoffEntry.details.previousOwner || undefined,
    nextOwner: handoffEntry.details.nextOwner || undefined,
    note: handoffEntry.details.note?.trim() || "",
    acknowledgedAt: acknowledgment?.createdAt,
    acknowledgedBy: acknowledgment?.actorId
  };
}

function getCurrentStageStartedAt(
  prescriptionId: string,
  currentStatus: PrescriptionStatus,
  fallbackCreatedAt: string,
  events: DomainEvent[]
) {
  const latestCurrentStatusEvent = events
    .filter(
      (event): event is Extract<DomainEvent, { eventType: "prescription.status_changed" }> =>
        event.aggregateId === prescriptionId &&
        event.eventType === "prescription.status_changed" &&
        event.payload.toStatus === currentStatus
    )
    .sort((left, right) => Date.parse(right.payload.updatedAt) - Date.parse(left.payload.updatedAt))[0];

  return latestCurrentStatusEvent?.payload.updatedAt ?? fallbackCreatedAt;
}

function getLatestPatientResponseSummary(
  prescriptionId: string,
  events: DomainEvent[]
): PatientResponseSummary | undefined {
  const latestPatientResponse = events
    .filter(
      (event): event is Extract<DomainEvent, { eventType: "prescription.patient_responded" }> =>
        event.aggregateId === prescriptionId && event.eventType === "prescription.patient_responded"
    )
    .sort((left, right) => Date.parse(right.payload.respondedAt) - Date.parse(left.payload.respondedAt))[0];

  if (!latestPatientResponse) {
    return undefined;
  }

  return {
    respondedAt: latestPatientResponse.payload.respondedAt,
    message: latestPatientResponse.payload.message
  };
}

function getLatestProviderResponseSummary(
  prescriptionId: string,
  events: DomainEvent[]
): ProviderResponseSummary | undefined {
  const latestProviderResponse = events
    .filter(
      (event): event is Extract<DomainEvent, { eventType: "prescription.provider_responded" }> =>
        event.aggregateId === prescriptionId && event.eventType === "prescription.provider_responded"
    )
    .sort((left, right) => Date.parse(right.payload.respondedAt) - Date.parse(left.payload.respondedAt))[0];

  if (!latestProviderResponse) {
    return undefined;
  }

  return {
    respondedAt: latestProviderResponse.payload.respondedAt,
    recipientAddress: latestProviderResponse.payload.recipientAddress,
    message: latestProviderResponse.payload.message,
    responseChannel: latestProviderResponse.payload.responseChannel
  };
}

function getProviderLifecycleSummary(
  prescriptionId: string,
  events: DomainEvent[],
  prescriberResolution: PrescriberResolutionSummary | undefined
): ProviderLifecycleSummary | undefined {
  const intakeEvent = events
    .filter(
      (event): event is Extract<DomainEvent, { eventType: "prescription.provider_received" }> =>
        event.aggregateId === prescriptionId && event.eventType === "prescription.provider_received"
    )
    .sort((left, right) => Date.parse(right.payload.receivedAt) - Date.parse(left.payload.receivedAt))[0];
  const clarificationEvent = events
    .filter(
      (event): event is Extract<DomainEvent, { eventType: "prescription.workflow_updated" }> =>
        event.aggregateId === prescriptionId &&
        event.eventType === "prescription.workflow_updated" &&
        event.payload.reason === "provider_question"
    )
    .sort((left, right) => Date.parse(right.payload.updatedAt) - Date.parse(left.payload.updatedAt))[0];
  const replyEvent = events
    .filter(
      (event): event is Extract<DomainEvent, { eventType: "prescription.provider_responded" }> =>
        event.aggregateId === prescriptionId && event.eventType === "prescription.provider_responded"
    )
    .sort((left, right) => Date.parse(right.payload.respondedAt) - Date.parse(left.payload.respondedAt))[0];

  if (!intakeEvent && !clarificationEvent && !replyEvent && !prescriberResolution) {
    return undefined;
  }

  return {
    intakeSentAt: intakeEvent?.payload.receivedAt,
    intakeSourceChannel: intakeEvent?.payload.sourceChannel,
    clarificationRequestedAt: clarificationEvent?.payload.updatedAt,
    clarificationRequestedBy: clarificationEvent?.payload.updatedBy,
    latestReplyReceivedAt: replyEvent?.payload.respondedAt,
    latestReplyChannel: replyEvent?.payload.responseChannel,
    latestReviewResolvedAt:
      replyEvent && prescriberResolution && Date.parse(prescriberResolution.resolvedAt) >= Date.parse(replyEvent.payload.respondedAt)
        ? prescriberResolution.resolvedAt
        : undefined,
    latestReviewResolvedBy:
      replyEvent && prescriberResolution && Date.parse(prescriberResolution.resolvedAt) >= Date.parse(replyEvent.payload.respondedAt)
        ? prescriberResolution.resolvedBy
        : undefined,
    latestReviewOutcome:
      replyEvent && prescriberResolution && Date.parse(prescriberResolution.resolvedAt) >= Date.parse(replyEvent.payload.respondedAt)
        ? prescriberResolution.resolution
        : undefined
  };
}

function getPatientResponseFollowUpSummary(
  prescription: PharmacistQueueItem["prescription"],
  events: DomainEvent[],
  patientResponseAutomation: OperationalWorkflowPolicy["patientResponseAutomation"]
): PatientResponseFollowUpSummary | undefined {
  if (
    prescription.workflowStateReason !== "patient_response" ||
    (prescription.workflowState !== "paused" && prescription.workflowState !== "blocked") ||
    !prescription.workflowStateUpdatedAt
  ) {
    return undefined;
  }

  const reminderEvents = events
    .filter(
      (event): event is Extract<DomainEvent, { eventType: "prescription.patient_response_reminder_sent" }> =>
        event.aggregateId === prescription.id &&
        event.eventType === "prescription.patient_response_reminder_sent" &&
        event.payload.workflowUpdatedAt === prescription.workflowStateUpdatedAt
    )
    .sort((left, right) => Date.parse(left.payload.remindedAt) - Date.parse(right.payload.remindedAt));
  const lastReminder = reminderEvents[reminderEvents.length - 1];
  const escalationEvent = events
    .filter(
      (event): event is Extract<DomainEvent, { eventType: "prescription.patient_response_escalated" }> =>
        event.aggregateId === prescription.id &&
        event.eventType === "prescription.patient_response_escalated" &&
        event.payload.workflowUpdatedAt === prescription.workflowStateUpdatedAt
    )
    .sort((left, right) => Date.parse(right.payload.escalatedAt) - Date.parse(left.payload.escalatedAt))[0];
  const reminderCount = reminderEvents.length;
  const lastReminderAt = lastReminder?.payload.remindedAt;
  const reminderAnchor = lastReminderAt ?? prescription.workflowStateUpdatedAt;
  const nextReminderAt =
    reminderCount < patientResponseAutomation.maxReminders
      ? new Date(
          Date.parse(reminderAnchor) + patientResponseAutomation.reminderIntervalHours * 60 * 60 * 1000
        ).toISOString()
      : undefined;

  return {
    waitingSince: prescription.workflowStateUpdatedAt,
    waitingAgeHours: Math.max(
      0,
      (Date.now() - Date.parse(prescription.workflowStateUpdatedAt)) / (1000 * 60 * 60)
    ),
    reminderCount,
    lastReminderAt,
    nextReminderAt,
    escalatedAt: escalationEvent?.payload.escalatedAt
  };
}

function getRecentOutreachAttempts(
  prescriptionId: string,
  events: DomainEvent[]
): OutreachAttemptSummary[] {
  return events
    .filter(
      (event): event is Extract<DomainEvent, { eventType: "prescription.outreach_attempt_logged" }> =>
        event.aggregateId === prescriptionId && event.eventType === "prescription.outreach_attempt_logged"
    )
    .sort((left, right) => Date.parse(right.payload.attemptedAt) - Date.parse(left.payload.attemptedAt))
    .slice(0, 3)
    .map((event) => ({
      attemptedAt: event.payload.attemptedAt,
      channel: event.payload.channel,
      note: event.payload.note,
      attemptedBy: event.payload.attemptedBy
    }));
}

function getRecentPayerOutreachAttempts(
  prescriptionId: string,
  events: DomainEvent[]
): PayerOutreachAttemptSummary[] {
  return events
    .filter(
      (event): event is Extract<DomainEvent, { eventType: "prescription.payer_outreach_attempt_logged" }> =>
        event.aggregateId === prescriptionId && event.eventType === "prescription.payer_outreach_attempt_logged"
    )
    .sort((left, right) => Date.parse(right.payload.attemptedAt) - Date.parse(left.payload.attemptedAt))
    .slice(0, 3)
    .map((event) => ({
      attemptedAt: event.payload.attemptedAt,
      channel: event.payload.channel,
      note: event.payload.note,
      attemptedBy: event.payload.attemptedBy
    }));
}

function getRecentPrescriberOutreachAttempts(
  prescriptionId: string,
  events: DomainEvent[]
): PrescriberOutreachAttemptSummary[] {
  return events
    .filter(
      (event): event is Extract<DomainEvent, { eventType: "prescription.prescriber_outreach_attempt_logged" }> =>
        event.aggregateId === prescriptionId && event.eventType === "prescription.prescriber_outreach_attempt_logged"
    )
    .sort((left, right) => Date.parse(right.payload.attemptedAt) - Date.parse(left.payload.attemptedAt))
    .slice(0, 3)
    .map((event) => ({
      attemptedAt: event.payload.attemptedAt,
      channel: event.payload.channel,
      note: event.payload.note,
      attemptedBy: event.payload.attemptedBy
    }));
}

function getRecentSupplierOutreachAttempts(
  prescriptionId: string,
  events: DomainEvent[]
): SupplierOutreachAttemptSummary[] {
  return events
    .filter(
      (event): event is Extract<DomainEvent, { eventType: "prescription.supplier_outreach_attempt_logged" }> =>
        event.aggregateId === prescriptionId && event.eventType === "prescription.supplier_outreach_attempt_logged"
    )
    .sort((left, right) => Date.parse(right.payload.attemptedAt) - Date.parse(left.payload.attemptedAt))
    .slice(0, 3)
    .map((event) => ({
      attemptedAt: event.payload.attemptedAt,
      channel: event.payload.channel,
      note: event.payload.note,
      attemptedBy: event.payload.attemptedBy
    }));
}

function getRecentSchedulingOutreachAttempts(
  prescriptionId: string,
  events: DomainEvent[]
): SchedulingOutreachAttemptSummary[] {
  return events
    .filter(
      (event): event is Extract<DomainEvent, { eventType: "prescription.scheduling_outreach_attempt_logged" }> =>
        event.aggregateId === prescriptionId && event.eventType === "prescription.scheduling_outreach_attempt_logged"
    )
    .sort((left, right) => Date.parse(right.payload.attemptedAt) - Date.parse(left.payload.attemptedAt))
    .slice(0, 3)
    .map((event) => ({
      attemptedAt: event.payload.attemptedAt,
      channel: event.payload.channel,
      note: event.payload.note,
      attemptedBy: event.payload.attemptedBy
    }));
}

function getRecentCarrierOutreachAttempts(
  prescriptionId: string,
  events: DomainEvent[]
): CarrierOutreachAttemptSummary[] {
  return events
    .filter(
      (event): event is Extract<DomainEvent, { eventType: "prescription.carrier_outreach_attempt_logged" }> =>
        event.aggregateId === prescriptionId && event.eventType === "prescription.carrier_outreach_attempt_logged"
    )
    .sort((left, right) => Date.parse(right.payload.attemptedAt) - Date.parse(left.payload.attemptedAt))
    .slice(0, 3)
    .map((event) => ({
      attemptedAt: event.payload.attemptedAt,
      channel: event.payload.channel,
      note: event.payload.note,
      attemptedBy: event.payload.attemptedBy
    }));
}

function getInsuranceResolutionSummary(
  prescription: PharmacistQueueItem["prescription"],
  events: DomainEvent[]
): InsuranceResolutionSummary | undefined {
  const resolutionEvent = events
    .filter(
      (event): event is Extract<DomainEvent, { eventType: "prescription.insurance_resolved" }> =>
        event.aggregateId === prescription.id && event.eventType === "prescription.insurance_resolved"
    )
    .sort((left, right) => Date.parse(right.payload.resolvedAt) - Date.parse(left.payload.resolvedAt))[0];

  if (resolutionEvent) {
    return {
      resolution: resolutionEvent.payload.resolution,
      resolvedAt: resolutionEvent.payload.resolvedAt,
      resolvedBy: resolutionEvent.payload.resolvedBy,
      note: resolutionEvent.payload.note,
      channel: resolutionEvent.payload.channel
    };
  }

  if (!prescription.insuranceResolution || !prescription.insuranceResolvedAt || !prescription.insuranceResolvedBy) {
    return undefined;
  }

  return {
    resolution: prescription.insuranceResolution,
    resolvedAt: prescription.insuranceResolvedAt,
    resolvedBy: prescription.insuranceResolvedBy,
    note: prescription.insuranceResolutionNote
  };
}

function getPrescriberResolutionSummary(
  prescription: PharmacistQueueItem["prescription"],
  events: DomainEvent[]
): PrescriberResolutionSummary | undefined {
  const resolutionEvent = events
    .filter(
      (event): event is Extract<DomainEvent, { eventType: "prescription.prescriber_resolved" }> =>
        event.aggregateId === prescription.id && event.eventType === "prescription.prescriber_resolved"
    )
    .sort((left, right) => Date.parse(right.payload.resolvedAt) - Date.parse(left.payload.resolvedAt))[0];

  if (resolutionEvent) {
    return {
      resolution: resolutionEvent.payload.resolution,
      resolvedAt: resolutionEvent.payload.resolvedAt,
      resolvedBy: resolutionEvent.payload.resolvedBy,
      note: resolutionEvent.payload.note,
      channel: resolutionEvent.payload.channel
    };
  }

  if (!prescription.prescriberResolution || !prescription.prescriberResolvedAt || !prescription.prescriberResolvedBy) {
    return undefined;
  }

  return {
    resolution: prescription.prescriberResolution,
    resolvedAt: prescription.prescriberResolvedAt,
    resolvedBy: prescription.prescriberResolvedBy,
    note: prescription.prescriberResolutionNote
  };
}

function getInventoryResolutionSummary(
  prescription: PharmacistQueueItem["prescription"],
  events: DomainEvent[]
): InventoryResolutionSummary | undefined {
  const resolutionEvent = events
    .filter(
      (event): event is Extract<DomainEvent, { eventType: "prescription.inventory_resolved" }> =>
        event.aggregateId === prescription.id && event.eventType === "prescription.inventory_resolved"
    )
    .sort((left, right) => Date.parse(right.payload.resolvedAt) - Date.parse(left.payload.resolvedAt))[0];

  if (resolutionEvent) {
    return {
      resolution: resolutionEvent.payload.resolution,
      resolvedAt: resolutionEvent.payload.resolvedAt,
      resolvedBy: resolutionEvent.payload.resolvedBy,
      note: resolutionEvent.payload.note,
      channel: resolutionEvent.payload.channel
    };
  }

  if (!prescription.inventoryResolution || !prescription.inventoryResolvedAt || !prescription.inventoryResolvedBy) {
    return undefined;
  }

  return {
    resolution: prescription.inventoryResolution,
    resolvedAt: prescription.inventoryResolvedAt,
    resolvedBy: prescription.inventoryResolvedBy,
    note: prescription.inventoryResolutionNote
  };
}

function getOutreachResolutionSummary(
  prescription: PharmacistQueueItem["prescription"],
  events: DomainEvent[]
): OutreachResolutionSummary | undefined {
  const resolutionEvent = events
    .filter(
      (event): event is Extract<DomainEvent, { eventType: "prescription.outreach_resolved" }> =>
        event.aggregateId === prescription.id && event.eventType === "prescription.outreach_resolved"
    )
    .sort((left, right) => Date.parse(right.payload.resolvedAt) - Date.parse(left.payload.resolvedAt))[0];

  if (resolutionEvent) {
    return {
      resolution: resolutionEvent.payload.resolution,
      resolvedAt: resolutionEvent.payload.resolvedAt,
      resolvedBy: resolutionEvent.payload.resolvedBy,
      note: resolutionEvent.payload.note,
      channel: resolutionEvent.payload.channel
    };
  }

  if (!prescription.outreachResolution || !prescription.outreachResolvedAt || !prescription.outreachResolvedBy) {
    return undefined;
  }

  return {
    resolution: prescription.outreachResolution,
    resolvedAt: prescription.outreachResolvedAt,
    resolvedBy: prescription.outreachResolvedBy,
    note: prescription.outreachResolutionNote
  };
}

function getSchedulingFulfillmentResolutionSummary(
  prescription: PharmacistQueueItem["prescription"],
  events: DomainEvent[]
): SchedulingFulfillmentResolutionSummary | undefined {
  const resolutionEvent = events
    .filter(
      (event): event is Extract<DomainEvent, { eventType: "prescription.scheduling_fulfillment_resolved" }> =>
        event.aggregateId === prescription.id && event.eventType === "prescription.scheduling_fulfillment_resolved"
    )
    .sort((left, right) => Date.parse(right.payload.resolvedAt) - Date.parse(left.payload.resolvedAt))[0];

  if (resolutionEvent) {
    return {
      resolution: resolutionEvent.payload.resolution,
      resolvedAt: resolutionEvent.payload.resolvedAt,
      resolvedBy: resolutionEvent.payload.resolvedBy,
      note: resolutionEvent.payload.note,
      channel: resolutionEvent.payload.channel
    };
  }

  if (
    !prescription.schedulingFulfillmentResolution ||
    !prescription.schedulingFulfillmentResolvedAt ||
    !prescription.schedulingFulfillmentResolvedBy
  ) {
    return undefined;
  }

  return {
    resolution: prescription.schedulingFulfillmentResolution,
    resolvedAt: prescription.schedulingFulfillmentResolvedAt,
    resolvedBy: prescription.schedulingFulfillmentResolvedBy,
    note: prescription.schedulingFulfillmentResolutionNote
  };
}

function getShipmentResolutionSummary(
  prescription: PharmacistQueueItem["prescription"],
  events: DomainEvent[]
): ShipmentResolutionSummary | undefined {
  const resolutionEvent = events
    .filter(
      (event): event is Extract<DomainEvent, { eventType: "prescription.shipment_resolved" }> =>
        event.aggregateId === prescription.id && event.eventType === "prescription.shipment_resolved"
    )
    .sort((left, right) => Date.parse(right.payload.resolvedAt) - Date.parse(left.payload.resolvedAt))[0];

  if (resolutionEvent) {
    return {
      resolution: resolutionEvent.payload.resolution,
      resolvedAt: resolutionEvent.payload.resolvedAt,
      resolvedBy: resolutionEvent.payload.resolvedBy,
      note: resolutionEvent.payload.note,
      channel: resolutionEvent.payload.channel
    };
  }

  if (!prescription.shipmentResolution || !prescription.shipmentResolvedAt || !prescription.shipmentResolvedBy) {
    return undefined;
  }

  return {
    resolution: prescription.shipmentResolution,
    resolvedAt: prescription.shipmentResolvedAt,
    resolvedBy: prescription.shipmentResolvedBy,
    note: prescription.shipmentResolutionNote
  };
}

function resolveAgingBucket(
  currentStageStartedAt: string,
  currentStageAgeHours: number,
  slaTargetHours?: number
): { agingBucket: PharmacistWorklistAgingBucket; minutesUntilDue?: number; dueAt?: string } {
  if (!slaTargetHours) {
    return { agingBucket: "on_track" };
  }

  const dueAt = new Date(Date.parse(currentStageStartedAt) + slaTargetHours * 60 * 60 * 1000).toISOString();
  const minutesUntilDue = Math.round((slaTargetHours - currentStageAgeHours) * 60);
  const dueSoonThresholdMinutes = Math.max(60, Math.round(slaTargetHours * 60 * 0.25));

  if (minutesUntilDue <= 0) {
    return { agingBucket: "overdue", minutesUntilDue, dueAt };
  }

  if (minutesUntilDue <= dueSoonThresholdMinutes) {
    return { agingBucket: "due_soon", minutesUntilDue, dueAt };
  }

  return { agingBucket: "on_track", minutesUntilDue, dueAt };
}

function resolvePriority(score: number): PharmacistWorklistPriority {
  if (score >= 95) {
    return "critical";
  }

  if (score >= 70) {
    return "high";
  }

  if (score >= 35) {
    return "medium";
  }

  return "low";
}

function isAwaitingExternalResponse(reason?: PrescriptionWorkflowReason) {
  return reason ? externalResponseReasons.has(reason) : false;
}

function formatWorkflowReason(reason?: PrescriptionWorkflowReason) {
  return reason ? reason.replaceAll("_", " ") : undefined;
}

function buildWorklistInsight(
  prescription: PharmacistQueueItem["prescription"],
  latestHandoff: PrescriptionHandoffSummary | undefined,
  latestPatientResponse: PatientResponseSummary | undefined,
  latestProviderResponse: ProviderResponseSummary | undefined,
  patientResponseFollowUp: PatientResponseFollowUpSummary | undefined,
  insuranceResolution: InsuranceResolutionSummary | undefined,
  prescriberResolution: PrescriberResolutionSummary | undefined,
  inventoryResolution: InventoryResolutionSummary | undefined,
  schedulingFulfillmentResolution: SchedulingFulfillmentResolutionSummary | undefined,
  shipmentResolution: ShipmentResolutionSummary | undefined,
  outreachResolution: OutreachResolutionSummary | undefined,
  events: DomainEvent[],
  workflowPolicy: OperationalExceptionFamilyPolicy
): PharmacistWorklistInsight {
  const awaitingExternalResponse = isAwaitingExternalResponse(prescription.workflowStateReason);
  const patientResponseNeedsReview =
    Boolean(latestPatientResponse) &&
    prescription.workflowState === "pending" &&
    prescription.workflowStateUpdatedBy === "patient";
  const providerResponseNeedsReview =
    Boolean(latestProviderResponse) && prescription.workflowStateReason === "provider_question";
  const executionBucket =
    prescription.workflowState === "blocked" || prescription.workflowState === "paused" ? "watch" : "active";
  const currentStageStartedAt = getCurrentStageStartedAt(
    prescription.id,
    prescription.status,
    prescription.createdAt,
    events
  );
  const currentStageAgeHours = Math.max(0, (Date.now() - Date.parse(currentStageStartedAt)) / (1000 * 60 * 60));
  const slaTargetHours = mapStageSlaHoursByStatus(workflowPolicy.stageSlaHours)[prescription.status];
  const { agingBucket: baseAgingBucket, minutesUntilDue: baseMinutesUntilDue, dueAt: baseDueAt } = resolveAgingBucket(
    currentStageStartedAt,
    currentStageAgeHours,
    slaTargetHours
  );
  const reasons: string[] = [];
  let agingBucket = baseAgingBucket;
  let minutesUntilDue = baseMinutesUntilDue;
  let dueAt = baseDueAt;
  let priorityScore = stagePriorityWeightByStatus[prescription.status] + Math.min(32, Math.floor(currentStageAgeHours));

  if (prescription.workflowState === "in_progress") {
    priorityScore += 14;
    reasons.unshift("Actively in progress");
  }

  if (patientResponseNeedsReview) {
    priorityScore += 46;
    reasons.unshift("Patient replied and work can resume");
  }

  if (providerResponseNeedsReview) {
    priorityScore += 42;
    reasons.unshift("Provider replied and needs pharmacist review");
  }

  if (prescription.workflowStateReason === "insurance_issue" && prescription.insuranceIssueSubtype) {
    reasons.unshift(`Insurance subtype: ${prescription.insuranceIssueSubtype.replaceAll("_", " ")}`);
  }

  if (prescription.workflowStateReason === "provider_question" && prescription.prescriberIssueSubtype) {
    reasons.unshift(`Prescriber subtype: ${prescription.prescriberIssueSubtype.replaceAll("_", " ")}`);
  }

  if (prescription.workflowStateReason === "inventory_shortage" && prescription.inventoryIssueSubtype) {
    reasons.unshift(`Inventory subtype: ${prescription.inventoryIssueSubtype.replaceAll("_", " ")}`);
  }

  if (
    prescription.workflowStateReason === "fulfillment_delay" &&
    prescription.schedulingFulfillmentIssueSubtype
  ) {
    reasons.unshift(
      `Fulfillment subtype: ${prescription.schedulingFulfillmentIssueSubtype.replaceAll("_", " ")}`
    );
  }

  if (prescription.workflowStateReason === "shipment_exception" && prescription.shipmentIssueSubtype) {
    reasons.unshift(`Shipment subtype: ${prescription.shipmentIssueSubtype.replaceAll("_", " ")}`);
  }

  if (insuranceResolution) {
    reasons.push(`Coverage resolution: ${insuranceResolution.resolution.replaceAll("_", " ")}`);
    if (insuranceResolution.note?.trim()) {
      reasons.push(insuranceResolution.note.trim());
    }
  }

  if (prescription.workflowStateReason === "insurance_issue" && !insuranceResolution) {
    priorityScore += 6;
  }

  if (prescription.workflowStateReason === "provider_question" && !prescriberResolution) {
    priorityScore += 6;
  }

  if (prescription.workflowStateReason === "inventory_shortage" && !inventoryResolution) {
    priorityScore += 6;
  }

  if (prescription.workflowStateReason === "fulfillment_delay" && !schedulingFulfillmentResolution) {
    priorityScore += 6;
  }

  if (prescription.workflowStateReason === "shipment_exception" && !shipmentResolution) {
    priorityScore += 10;
  }

  if (prescriberResolution) {
    reasons.push(`Prescriber resolution: ${prescriberResolution.resolution.replaceAll("_", " ")}`);
    if (prescriberResolution.note?.trim()) {
      reasons.push(prescriberResolution.note.trim());
    }
  }

  if (inventoryResolution) {
    reasons.push(`Inventory resolution: ${inventoryResolution.resolution.replaceAll("_", " ")}`);
    if (inventoryResolution.note?.trim()) {
      reasons.push(inventoryResolution.note.trim());
    }
  }

  if (schedulingFulfillmentResolution) {
    reasons.push(`Fulfillment resolution: ${schedulingFulfillmentResolution.resolution.replaceAll("_", " ")}`);
    if (schedulingFulfillmentResolution.note?.trim()) {
      reasons.push(schedulingFulfillmentResolution.note.trim());
    }
  }

  if (shipmentResolution) {
    reasons.push(`Shipment resolution: ${shipmentResolution.resolution.replaceAll("_", " ")}`);
    if (shipmentResolution.note?.trim()) {
      reasons.push(shipmentResolution.note.trim());
    }
  }

  if (outreachResolution?.resolution === "unable_to_reach") {
    priorityScore = Math.min(priorityScore, 18);
    reasons.unshift("Outreach concluded: unable to reach patient");
  }

  if (outreachResolution?.resolution === "closed_alternate_channel") {
    reasons.unshift("Resolved by alternate outreach channel");
  }

  if (outreachResolution?.resolution === "resolved_after_reply") {
    reasons.unshift("Resolved after patient reply");
  }

  if (prescription.workflowState === "paused") {
    priorityScore = Math.max(12, Math.min(priorityScore, 24));
    agingBucket = "on_track";
    minutesUntilDue = undefined;
    dueAt = undefined;
    reasons.unshift(
      `Snoozed${prescription.snoozedUntil ? ` until ${new Date(prescription.snoozedUntil).toLocaleString()}` : ""}`
    );
  }

  if (prescription.workflowState === "blocked") {
    priorityScore = Math.max(18, Math.min(priorityScore, awaitingExternalResponse ? 30 : 40));
    agingBucket = "on_track";
    minutesUntilDue = undefined;
    dueAt = undefined;
    reasons.unshift("Blocked from active queue progress");
  }

  if (awaitingExternalResponse) {
    reasons.unshift(`Awaiting external response: ${formatWorkflowReason(prescription.workflowStateReason)}`);
  } else if (prescription.workflowStateReason) {
    reasons.unshift(`Workflow reason: ${formatWorkflowReason(prescription.workflowStateReason)}`);
  }

  if (patientResponseFollowUp) {
    reasons.push(
      `Patient outreach reminders sent: ${patientResponseFollowUp.reminderCount}${patientResponseFollowUp.nextReminderAt ? ` | next reminder ${new Date(patientResponseFollowUp.nextReminderAt).toLocaleString()}` : ""}`
    );
    if (patientResponseFollowUp.escalatedAt) {
      reasons.push(`Patient response follow-up escalated ${new Date(patientResponseFollowUp.escalatedAt).toLocaleString()}`);
    }
  }

  if (outreachResolution?.note?.trim()) {
    reasons.push(outreachResolution.note.trim());
  }

  if (prescription.workflowStateNote?.trim()) {
    reasons.push(prescription.workflowStateNote.trim());
  }

  if (prescription.status !== "shipped" && !prescription.assignedPharmacistUsername) {
    priorityScore += 16;
    reasons.push("Unassigned active prescription");
  }

  if (latestHandoff) {
    priorityScore += 18;
    reasons.push("Shift-change context attached");

    if (!latestHandoff.acknowledgedAt) {
      priorityScore += 30;
      reasons.push("Handoff still needs acknowledgment");
    }
  }

  if (executionBucket === "active" && agingBucket === "due_soon") {
    priorityScore += 36;
    reasons.unshift("SLA due soon");
  }

  if (executionBucket === "active" && agingBucket === "overdue") {
    priorityScore += 60 + Math.min(18, Math.ceil(Math.abs(minutesUntilDue ?? 0) / 60));
    reasons.unshift("SLA overdue");
  }

  if (prescription.status === "ready_for_fulfillment") {
    reasons.push("Ready for fulfillment handoff");
  } else if (prescription.status === "payment_pending") {
    reasons.push("Waiting on payment or coverage follow-up");
  } else if (prescription.status === "under_review") {
    reasons.push("Clinical review in progress");
  } else if (prescription.status === "received") {
    reasons.push("New intake awaiting pharmacist review");
  }

  if (
    prescription.status === "shipped" &&
    prescription.workflowStateReason !== "shipment_exception" &&
    !shipmentResolution
  ) {
    reasons.length = 0;
    reasons.push("Shipment completed");
    priorityScore = 0;
    agingBucket = "on_track";
    minutesUntilDue = undefined;
    dueAt = undefined;
  }

  return {
    currentStageStartedAt,
    currentStageAgeHours,
    slaTargetHours,
    dueAt,
    minutesUntilDue,
    agingBucket,
    priority: resolvePriority(priorityScore),
    priorityScore,
    executionBucket,
    awaitingExternalResponse,
    patientResponseNeedsReview,
    providerResponseNeedsReview,
    reasons
  };
}

export async function movePrescriptionToStatus(
  prescriptionId: string,
  status: PrescriptionStatus,
  pharmacistId: string,
  note?: string,
  shipment?: {
    shipmentCarrier?: string;
    trackingNumber?: string;
    estimatedDeliveryDate?: string;
  }
) {
  const before = await getPrescription(prescriptionId);
  const prescription = await updatePrescriptionStatus(prescriptionId, status, shipment);

  if (prescription) {
    const updatedAt = new Date().toISOString();
    await publishDomainEvent({
      eventType: "prescription.status_changed",
      aggregateType: "prescription",
      aggregateId: prescriptionId,
      payload: {
        prescriptionId,
        patientId: prescription.patientId,
        fromStatus: before?.status ?? "received",
        toStatus: status,
        updatedAt,
        note,
        shipmentCarrier: prescription.shipmentCarrier,
        trackingNumber: prescription.trackingNumber,
        estimatedDeliveryDate: prescription.estimatedDeliveryDate,
        shippedAt: prescription.shippedAt
      }
    });

    await recordAuditEvent({
      actorId: pharmacistId,
      actorRole: "pharmacist",
      action: "prescription.status_updated",
      targetType: "prescription",
      targetId: prescriptionId,
      details: {
        fromStatus: before?.status ?? "unknown",
        toStatus: status,
        ...(note ? { note } : {}),
        ...(prescription.shipmentCarrier ? { shipmentCarrier: prescription.shipmentCarrier } : {}),
        ...(prescription.trackingNumber ? { trackingNumber: prescription.trackingNumber } : {}),
        ...(prescription.estimatedDeliveryDate ? { estimatedDeliveryDate: prescription.estimatedDeliveryDate } : {})
      }
    });
  }

  return prescription;
}

export async function movePrescriptionToWorkflowState(
  prescriptionId: string,
  workflowState: PrescriptionWorkflowState,
  pharmacistId: string,
  actorRole: "pharmacist" | "admin",
  options?: {
    reason?: PrescriptionWorkflowReason;
    insuranceIssueSubtype?: InsuranceIssueSubtype;
    prescriberIssueSubtype?: PrescriberIssueSubtype;
    inventoryIssueSubtype?: InventoryIssueSubtype;
    schedulingFulfillmentIssueSubtype?: SchedulingFulfillmentIssueSubtype;
    shipmentIssueSubtype?: ShipmentIssueSubtype;
    note?: string;
    patientFacingAsk?: string;
    snoozedUntil?: string;
  }
) {
  const before = await getPrescription(prescriptionId);
  const prescription = await updatePrescriptionWorkflow(prescriptionId, {
    workflowState,
    reason: options?.reason,
    insuranceIssueSubtype: options?.insuranceIssueSubtype,
    prescriberIssueSubtype: options?.prescriberIssueSubtype,
    inventoryIssueSubtype: options?.inventoryIssueSubtype,
    schedulingFulfillmentIssueSubtype: options?.schedulingFulfillmentIssueSubtype,
    shipmentIssueSubtype: options?.shipmentIssueSubtype,
    note: options?.note,
    patientFacingAsk: options?.patientFacingAsk,
    updatedBy: pharmacistId,
    snoozedUntil: options?.snoozedUntil
  });

  if (prescription) {
    const updatedAt = new Date().toISOString();

    await publishDomainEvent({
      eventType: "prescription.workflow_updated",
      aggregateType: "prescription",
      aggregateId: prescriptionId,
      payload: {
        prescriptionId,
        patientId: prescription.patientId,
        fromWorkflowState: before?.workflowState ?? "pending",
        toWorkflowState: workflowState,
        reason: options?.reason,
        insuranceIssueSubtype: options?.insuranceIssueSubtype,
        prescriberIssueSubtype: options?.prescriberIssueSubtype,
        inventoryIssueSubtype: options?.inventoryIssueSubtype,
        schedulingFulfillmentIssueSubtype: options?.schedulingFulfillmentIssueSubtype,
        shipmentIssueSubtype: options?.shipmentIssueSubtype,
        note: options?.note,
        patientFacingAsk: options?.patientFacingAsk,
        snoozedUntil: prescription.snoozedUntil,
        updatedAt,
        updatedBy: pharmacistId
      }
    });

    await recordAuditEvent({
      actorId: pharmacistId,
      actorRole,
      action: "prescription.workflow_updated",
      targetType: "prescription",
      targetId: prescriptionId,
      details: {
        fromWorkflowState: before?.workflowState ?? "pending",
        toWorkflowState: workflowState,
        ...(options?.reason ? { reason: options.reason } : {}),
        ...(options?.insuranceIssueSubtype ? { insuranceIssueSubtype: options.insuranceIssueSubtype } : {}),
        ...(options?.prescriberIssueSubtype ? { prescriberIssueSubtype: options.prescriberIssueSubtype } : {}),
        ...(options?.inventoryIssueSubtype ? { inventoryIssueSubtype: options.inventoryIssueSubtype } : {}),
        ...(options?.schedulingFulfillmentIssueSubtype
          ? { schedulingFulfillmentIssueSubtype: options.schedulingFulfillmentIssueSubtype }
          : {}),
        ...(options?.shipmentIssueSubtype ? { shipmentIssueSubtype: options.shipmentIssueSubtype } : {}),
        ...(options?.note ? { note: options.note } : {}),
        ...(options?.patientFacingAsk ? { patientFacingAsk: options.patientFacingAsk } : {}),
        ...(prescription.snoozedUntil ? { snoozedUntil: prescription.snoozedUntil } : {})
      }
    });
  }

  return prescription;
}

export async function logPayerOutreachAttempt(
  prescriptionId: string,
  actorId: string,
  actorRole: "pharmacist" | "admin",
  input: {
    channel: PayerOutreachChannel;
    note: string;
    insuranceIssueSubtype?: InsuranceIssueSubtype;
  }
) {
  const prescription = await getPrescription(prescriptionId);

  if (!prescription) {
    return null;
  }

  const attemptedAt = new Date().toISOString();

  await publishDomainEvent({
    eventType: "prescription.payer_outreach_attempt_logged",
    aggregateType: "prescription",
    aggregateId: prescriptionId,
    payload: {
      prescriptionId,
      patientId: prescription.patientId,
      insuranceIssueSubtype: input.insuranceIssueSubtype ?? prescription.insuranceIssueSubtype,
      channel: input.channel,
      note: input.note.trim(),
      attemptedAt,
      attemptedBy: actorId
    }
  });

  await recordAuditEvent({
    actorId,
    actorRole,
    action: "prescription.payer_outreach_attempt_logged",
    targetType: "prescription",
    targetId: prescriptionId,
    details: {
      channel: input.channel,
      note: input.note.trim(),
      attemptedAt,
      ...(input.insuranceIssueSubtype ?? prescription.insuranceIssueSubtype
        ? { insuranceIssueSubtype: input.insuranceIssueSubtype ?? prescription.insuranceIssueSubtype ?? "other" }
        : {})
    }
  });

  return prescription;
}

export async function logPrescriberOutreachAttempt(
  prescriptionId: string,
  actorId: string,
  actorRole: "pharmacist" | "admin",
  input: {
    channel: PrescriberOutreachChannel;
    note: string;
    prescriberIssueSubtype?: PrescriberIssueSubtype;
  }
) {
  const prescription = await getPrescription(prescriptionId);

  if (!prescription) {
    return null;
  }

  const attemptedAt = new Date().toISOString();

  await publishDomainEvent({
    eventType: "prescription.prescriber_outreach_attempt_logged",
    aggregateType: "prescription",
    aggregateId: prescriptionId,
    payload: {
      prescriptionId,
      patientId: prescription.patientId,
      prescriberIssueSubtype: input.prescriberIssueSubtype ?? prescription.prescriberIssueSubtype,
      channel: input.channel,
      note: input.note.trim(),
      attemptedAt,
      attemptedBy: actorId
    }
  });

  await recordAuditEvent({
    actorId,
    actorRole,
    action: "prescription.prescriber_outreach_attempt_logged",
    targetType: "prescription",
    targetId: prescriptionId,
    details: {
      channel: input.channel,
      note: input.note.trim(),
      attemptedAt,
      ...(input.prescriberIssueSubtype ?? prescription.prescriberIssueSubtype
        ? { prescriberIssueSubtype: input.prescriberIssueSubtype ?? prescription.prescriberIssueSubtype ?? "other" }
        : {})
    }
  });

  return prescription;
}

export async function logSupplierOutreachAttempt(
  prescriptionId: string,
  actorId: string,
  actorRole: "pharmacist" | "admin",
  input: {
    channel: SupplierOutreachChannel;
    note: string;
    inventoryIssueSubtype?: InventoryIssueSubtype;
  }
) {
  const prescription = await getPrescription(prescriptionId);

  if (!prescription) {
    return null;
  }

  const attemptedAt = new Date().toISOString();

  await publishDomainEvent({
    eventType: "prescription.supplier_outreach_attempt_logged",
    aggregateType: "prescription",
    aggregateId: prescriptionId,
    payload: {
      prescriptionId,
      patientId: prescription.patientId,
      inventoryIssueSubtype: input.inventoryIssueSubtype ?? prescription.inventoryIssueSubtype,
      channel: input.channel,
      note: input.note.trim(),
      attemptedAt,
      attemptedBy: actorId
    }
  });

  await recordAuditEvent({
    actorId,
    actorRole,
    action: "prescription.supplier_outreach_attempt_logged",
    targetType: "prescription",
    targetId: prescriptionId,
    details: {
      channel: input.channel,
      note: input.note.trim(),
      attemptedAt,
      ...(input.inventoryIssueSubtype ?? prescription.inventoryIssueSubtype
        ? { inventoryIssueSubtype: input.inventoryIssueSubtype ?? prescription.inventoryIssueSubtype ?? "other" }
        : {})
    }
  });

  return prescription;
}

export async function logSchedulingOutreachAttempt(
  prescriptionId: string,
  actorId: string,
  actorRole: "pharmacist" | "admin",
  input: {
    channel: SchedulingOutreachChannel;
    note: string;
    schedulingFulfillmentIssueSubtype?: SchedulingFulfillmentIssueSubtype;
  }
) {
  const prescription = await getPrescription(prescriptionId);

  if (!prescription) {
    return null;
  }

  const attemptedAt = new Date().toISOString();

  await publishDomainEvent({
    eventType: "prescription.scheduling_outreach_attempt_logged",
    aggregateType: "prescription",
    aggregateId: prescriptionId,
    payload: {
      prescriptionId,
      patientId: prescription.patientId,
      schedulingFulfillmentIssueSubtype:
        input.schedulingFulfillmentIssueSubtype ?? prescription.schedulingFulfillmentIssueSubtype,
      channel: input.channel,
      note: input.note.trim(),
      attemptedAt,
      attemptedBy: actorId
    }
  });

  await recordAuditEvent({
    actorId,
    actorRole,
    action: "prescription.scheduling_outreach_attempt_logged",
    targetType: "prescription",
    targetId: prescriptionId,
    details: {
      channel: input.channel,
      note: input.note.trim(),
      attemptedAt,
      ...(input.schedulingFulfillmentIssueSubtype ?? prescription.schedulingFulfillmentIssueSubtype
        ? {
            schedulingFulfillmentIssueSubtype:
              input.schedulingFulfillmentIssueSubtype ?? prescription.schedulingFulfillmentIssueSubtype ?? "other"
          }
        : {})
    }
  });

  return prescription;
}

export async function logCarrierOutreachAttempt(
  prescriptionId: string,
  actorId: string,
  actorRole: "pharmacist" | "admin",
  input: {
    channel: CarrierOutreachChannel;
    note: string;
    shipmentIssueSubtype?: ShipmentIssueSubtype;
  }
) {
  const prescription = await getPrescription(prescriptionId);

  if (!prescription) {
    return null;
  }

  const attemptedAt = new Date().toISOString();

  await publishDomainEvent({
    eventType: "prescription.carrier_outreach_attempt_logged",
    aggregateType: "prescription",
    aggregateId: prescriptionId,
    payload: {
      prescriptionId,
      patientId: prescription.patientId,
      shipmentIssueSubtype: input.shipmentIssueSubtype ?? prescription.shipmentIssueSubtype,
      channel: input.channel,
      note: input.note.trim(),
      attemptedAt,
      attemptedBy: actorId
    }
  });

  await recordAuditEvent({
    actorId,
    actorRole,
    action: "prescription.carrier_outreach_attempt_logged",
    targetType: "prescription",
    targetId: prescriptionId,
    details: {
      channel: input.channel,
      note: input.note.trim(),
      attemptedAt,
      ...(input.shipmentIssueSubtype ?? prescription.shipmentIssueSubtype
        ? { shipmentIssueSubtype: input.shipmentIssueSubtype ?? prescription.shipmentIssueSubtype ?? "other" }
        : {})
    }
  });

  return prescription;
}

export async function resolveInsuranceWorkflow(
  prescriptionId: string,
  actorId: string,
  actorRole: "pharmacist" | "admin",
  input: {
    resolution: InsuranceResolution;
    note?: string;
    patientFacingAsk?: string;
    channel?: PayerOutreachChannel;
    insuranceIssueSubtype?: InsuranceIssueSubtype;
  }
) {
  const prescription = await getPrescription(prescriptionId);

  if (!prescription) {
    return null;
  }

  const resolvedAt = new Date().toISOString();
  let nextWorkflowState: PrescriptionWorkflowState = prescription.workflowState;
  let nextReason: PrescriptionWorkflowReason | undefined = prescription.workflowStateReason;
  let workflowNote = input.note?.trim();

  if (
    input.resolution === "approved_by_payer" ||
    input.resolution === "authorization_approved" ||
    input.resolution === "alternate_benefit_found"
  ) {
    nextWorkflowState = "pending";
    nextReason = undefined;
  }

  if (input.resolution === "coverage_denied") {
    nextWorkflowState = "blocked";
    nextReason = "insurance_issue";
    workflowNote = workflowNote || "Coverage was denied and needs pharmacist review before this prescription can continue.";
  }

  if (input.resolution === "patient_action_required") {
    nextWorkflowState = "blocked";
    nextReason = "insurance_issue";
    workflowNote =
      workflowNote || "Additional coverage details are needed before the pharmacy team can continue this prescription.";
  }

  const patientFacingAsk =
    input.resolution === "patient_action_required"
      ? input.patientFacingAsk?.trim() ||
        "Share updated insurance or coverage details with the pharmacy team so this prescription can continue."
      : undefined;

  const updatedPrescription = await updatePrescriptionWorkflow(prescriptionId, {
    workflowState: nextWorkflowState,
    reason: nextReason,
    insuranceIssueSubtype: input.insuranceIssueSubtype ?? prescription.insuranceIssueSubtype,
    note: workflowNote,
    patientFacingAsk,
    updatedBy: actorId
  });

  await updatePrescriptionInsuranceResolution(prescriptionId, {
    resolution: input.resolution,
    note: input.note?.trim(),
    resolvedAt,
    resolvedBy: actorId
  });

  await publishDomainEvent({
    eventType: "prescription.insurance_resolved",
    aggregateType: "prescription",
    aggregateId: prescriptionId,
    payload: {
      prescriptionId,
      patientId: prescription.patientId,
      insuranceIssueSubtype: input.insuranceIssueSubtype ?? prescription.insuranceIssueSubtype,
      resolution: input.resolution,
      note: input.note?.trim(),
      patientFacingAsk,
      channel: input.channel,
      resolvedAt,
      resolvedBy: actorId
    }
  });

  await recordAuditEvent({
    actorId,
    actorRole,
    action: "prescription.insurance_resolved",
    targetType: "prescription",
    targetId: prescriptionId,
    details: {
      resolution: input.resolution,
      ...(input.channel ? { channel: input.channel } : {}),
      ...(input.note?.trim() ? { note: input.note.trim() } : {}),
      ...(patientFacingAsk ? { patientFacingAsk } : {}),
      ...(input.insuranceIssueSubtype ?? prescription.insuranceIssueSubtype
        ? { insuranceIssueSubtype: input.insuranceIssueSubtype ?? prescription.insuranceIssueSubtype ?? "other" }
        : {}),
      resolvedAt
    }
  });

  return updatedPrescription
    ? {
        ...updatedPrescription,
        insuranceResolution: input.resolution,
        insuranceResolutionNote: input.note?.trim(),
        patientFacingAsk,
        insuranceResolvedAt: resolvedAt,
        insuranceResolvedBy: actorId
      }
    : updatedPrescription;
}

export async function resolvePrescriberWorkflow(
  prescriptionId: string,
  actorId: string,
  actorRole: "pharmacist" | "admin",
  input: {
    resolution: PrescriberResolution;
    note?: string;
    patientFacingAsk?: string;
    channel?: PrescriberOutreachChannel;
    prescriberIssueSubtype?: PrescriberIssueSubtype;
  }
) {
  const prescription = await getPrescription(prescriptionId);

  if (!prescription) {
    return null;
  }

  const resolvedAt = new Date().toISOString();
  let nextWorkflowState: PrescriptionWorkflowState = prescription.workflowState;
  let nextReason: PrescriptionWorkflowReason | undefined = prescription.workflowStateReason;
  let workflowNote = input.note?.trim();

  if (
    input.resolution === "clarification_received" ||
    input.resolution === "change_approved" ||
    input.resolution === "refill_approved"
  ) {
    nextWorkflowState = "pending";
    nextReason = undefined;
  }

  if (input.resolution === "prescriber_denied") {
    nextWorkflowState = "blocked";
    nextReason = "provider_question";
    workflowNote =
      workflowNote || "The prescriber response requires pharmacist follow-up before this prescription can continue.";
  }

  if (input.resolution === "patient_action_required") {
    nextWorkflowState = "blocked";
    nextReason = "provider_question";
    workflowNote =
      workflowNote || "The patient may need to contact their prescriber before this prescription can continue.";
  }

  const patientFacingAsk =
    input.resolution === "patient_action_required"
      ? input.patientFacingAsk?.trim() ||
        "Contact your prescriber and share any needed approval or clarification details with the pharmacy team."
      : undefined;

  const updatedPrescription = await updatePrescriptionWorkflow(prescriptionId, {
    workflowState: nextWorkflowState,
    reason: nextReason,
    prescriberIssueSubtype: input.prescriberIssueSubtype ?? prescription.prescriberIssueSubtype,
    note: workflowNote,
    patientFacingAsk,
    updatedBy: actorId
  });

  await updatePrescriptionPrescriberResolution(prescriptionId, {
    resolution: input.resolution,
    note: input.note?.trim(),
    resolvedAt,
    resolvedBy: actorId
  });

  await publishDomainEvent({
    eventType: "prescription.prescriber_resolved",
    aggregateType: "prescription",
    aggregateId: prescriptionId,
    payload: {
      prescriptionId,
      patientId: prescription.patientId,
      prescriberIssueSubtype: input.prescriberIssueSubtype ?? prescription.prescriberIssueSubtype,
      resolution: input.resolution,
      note: input.note?.trim(),
      patientFacingAsk,
      channel: input.channel,
      resolvedAt,
      resolvedBy: actorId
    }
  });

  await recordAuditEvent({
    actorId,
    actorRole,
    action: "prescription.prescriber_resolved",
    targetType: "prescription",
    targetId: prescriptionId,
    details: {
      resolution: input.resolution,
      ...(input.channel ? { channel: input.channel } : {}),
      ...(input.note?.trim() ? { note: input.note.trim() } : {}),
      ...(patientFacingAsk ? { patientFacingAsk } : {}),
      ...(input.prescriberIssueSubtype ?? prescription.prescriberIssueSubtype
        ? { prescriberIssueSubtype: input.prescriberIssueSubtype ?? prescription.prescriberIssueSubtype ?? "other" }
        : {}),
      resolvedAt
    }
  });

  return updatedPrescription
    ? {
        ...updatedPrescription,
        prescriberResolution: input.resolution,
        prescriberResolutionNote: input.note?.trim(),
        patientFacingAsk,
        prescriberResolvedAt: resolvedAt,
        prescriberResolvedBy: actorId
      }
    : updatedPrescription;
}

export async function resolveInventoryWorkflow(
  prescriptionId: string,
  actorId: string,
  actorRole: "pharmacist" | "admin",
  input: {
    resolution: InventoryResolution;
    note?: string;
    patientFacingAsk?: string;
    channel?: SupplierOutreachChannel;
    inventoryIssueSubtype?: InventoryIssueSubtype;
  }
) {
  const prescription = await getPrescription(prescriptionId);

  if (!prescription) {
    return null;
  }

  const resolvedAt = new Date().toISOString();
  let nextWorkflowState: PrescriptionWorkflowState = prescription.workflowState;
  let nextReason: PrescriptionWorkflowReason | undefined = prescription.workflowStateReason;
  let workflowNote = input.note?.trim();

  if (
    input.resolution === "stock_confirmed" ||
    input.resolution === "partial_fill_available" ||
    input.resolution === "substitution_available"
  ) {
    nextWorkflowState = "pending";
    nextReason = undefined;
  }

  if (input.resolution === "restock_eta_confirmed") {
    nextWorkflowState = "paused";
    nextReason = "inventory_shortage";
    workflowNote = workflowNote || "Restock timing confirmed. The pharmacy team will resume when supply arrives.";
  }

  if (input.resolution === "inventory_unavailable" || input.resolution === "patient_action_required") {
    nextWorkflowState = "blocked";
    nextReason = "inventory_shortage";
    workflowNote =
      workflowNote ||
      (input.resolution === "patient_action_required"
        ? "The pharmacy team may need to review alternate fulfillment options with the patient."
        : "Inventory remains unavailable and needs pharmacist follow-up before this prescription can continue.");
  }

  const patientFacingAsk =
    input.resolution === "patient_action_required"
      ? input.patientFacingAsk?.trim() ||
        "Reply with your preferred alternate fill option or any availability details the pharmacy team requested."
      : undefined;

  const updatedPrescription = await updatePrescriptionWorkflow(prescriptionId, {
    workflowState: nextWorkflowState,
    reason: nextReason,
    inventoryIssueSubtype: input.inventoryIssueSubtype ?? prescription.inventoryIssueSubtype,
    note: workflowNote,
    patientFacingAsk,
    updatedBy: actorId,
    snoozedUntil:
      nextWorkflowState === "paused" ? new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString() : undefined
  });

  await updatePrescriptionInventoryResolution(prescriptionId, {
    resolution: input.resolution,
    note: input.note?.trim(),
    resolvedAt,
    resolvedBy: actorId
  });

  await publishDomainEvent({
    eventType: "prescription.inventory_resolved",
    aggregateType: "prescription",
    aggregateId: prescriptionId,
    payload: {
      prescriptionId,
      patientId: prescription.patientId,
      inventoryIssueSubtype: input.inventoryIssueSubtype ?? prescription.inventoryIssueSubtype,
      resolution: input.resolution,
      note: input.note?.trim(),
      channel: input.channel,
      resolvedAt,
      resolvedBy: actorId
    }
  });

  await recordAuditEvent({
    actorId,
    actorRole,
    action: "prescription.inventory_resolved",
    targetType: "prescription",
    targetId: prescriptionId,
    details: {
      resolution: input.resolution,
      ...(input.channel ? { channel: input.channel } : {}),
      ...(input.note?.trim() ? { note: input.note.trim() } : {}),
      ...(patientFacingAsk ? { patientFacingAsk } : {}),
      ...(input.inventoryIssueSubtype ?? prescription.inventoryIssueSubtype
        ? { inventoryIssueSubtype: input.inventoryIssueSubtype ?? prescription.inventoryIssueSubtype ?? "other" }
        : {}),
      resolvedAt
    }
  });

  return updatedPrescription
    ? {
        ...updatedPrescription,
        inventoryResolution: input.resolution,
        inventoryResolutionNote: input.note?.trim(),
        patientFacingAsk,
        inventoryResolvedAt: resolvedAt,
        inventoryResolvedBy: actorId
      }
    : updatedPrescription;
}

export async function resolveSchedulingFulfillmentWorkflow(
  prescriptionId: string,
  actorId: string,
  actorRole: "pharmacist" | "admin",
  input: {
    resolution: SchedulingFulfillmentResolution;
    note?: string;
    patientFacingAsk?: string;
    channel?: SchedulingOutreachChannel;
    schedulingFulfillmentIssueSubtype?: SchedulingFulfillmentIssueSubtype;
  }
) {
  const prescription = await getPrescription(prescriptionId);

  if (!prescription) {
    return null;
  }

  const resolvedAt = new Date().toISOString();
  let nextWorkflowState: PrescriptionWorkflowState = prescription.workflowState;
  let nextReason: PrescriptionWorkflowReason | undefined = prescription.workflowStateReason;
  let workflowNote = input.note?.trim();

  if (
    input.resolution === "delivery_scheduled" ||
    input.resolution === "pickup_scheduled" ||
    input.resolution === "address_confirmed" ||
    input.resolution === "rescheduled_after_miss"
  ) {
    nextWorkflowState = "pending";
    nextReason = undefined;
  }

  if (input.resolution === "unable_to_schedule") {
    nextWorkflowState = "blocked";
    nextReason = "fulfillment_delay";
    workflowNote =
      workflowNote || "Fulfillment timing still needs coordination before this prescription can continue.";
  }

  if (input.resolution === "patient_action_required") {
    nextWorkflowState = "blocked";
    nextReason = "fulfillment_delay";
    workflowNote =
      workflowNote || "The patient needs to confirm a delivery or pickup detail before this prescription can continue.";
  }

  const patientFacingAsk =
    input.resolution === "patient_action_required"
      ? input.patientFacingAsk?.trim() ||
        "Confirm the delivery, pickup, address, or signature details the pharmacy team still needs."
      : undefined;

  const updatedPrescription = await updatePrescriptionWorkflow(prescriptionId, {
    workflowState: nextWorkflowState,
    reason: nextReason,
    schedulingFulfillmentIssueSubtype:
      input.schedulingFulfillmentIssueSubtype ?? prescription.schedulingFulfillmentIssueSubtype,
    note: workflowNote,
    patientFacingAsk,
    updatedBy: actorId
  });

  await updatePrescriptionSchedulingFulfillmentResolution(prescriptionId, {
    resolution: input.resolution,
    note: input.note?.trim(),
    resolvedAt,
    resolvedBy: actorId
  });

  await publishDomainEvent({
    eventType: "prescription.scheduling_fulfillment_resolved",
    aggregateType: "prescription",
    aggregateId: prescriptionId,
    payload: {
      prescriptionId,
      patientId: prescription.patientId,
      schedulingFulfillmentIssueSubtype:
        input.schedulingFulfillmentIssueSubtype ?? prescription.schedulingFulfillmentIssueSubtype,
      resolution: input.resolution,
      note: input.note?.trim(),
      patientFacingAsk,
      channel: input.channel,
      resolvedAt,
      resolvedBy: actorId
    }
  });

  await recordAuditEvent({
    actorId,
    actorRole,
    action: "prescription.scheduling_fulfillment_resolved",
    targetType: "prescription",
    targetId: prescriptionId,
    details: {
      resolution: input.resolution,
      ...(input.channel ? { channel: input.channel } : {}),
      ...(input.note?.trim() ? { note: input.note.trim() } : {}),
      ...(patientFacingAsk ? { patientFacingAsk } : {}),
      ...(input.schedulingFulfillmentIssueSubtype ?? prescription.schedulingFulfillmentIssueSubtype
        ? {
            schedulingFulfillmentIssueSubtype:
              input.schedulingFulfillmentIssueSubtype ?? prescription.schedulingFulfillmentIssueSubtype ?? "other"
          }
        : {}),
      resolvedAt
    }
  });

  return updatedPrescription
    ? {
        ...updatedPrescription,
        schedulingFulfillmentResolution: input.resolution,
        schedulingFulfillmentResolutionNote: input.note?.trim(),
        patientFacingAsk,
        schedulingFulfillmentResolvedAt: resolvedAt,
        schedulingFulfillmentResolvedBy: actorId
      }
    : updatedPrescription;
}

export async function resolveShipmentWorkflow(
  prescriptionId: string,
  actorId: string,
  actorRole: "pharmacist" | "admin",
  input: {
    resolution: ShipmentResolution;
    note?: string;
    patientFacingAsk?: string;
    channel?: CarrierOutreachChannel;
    shipmentIssueSubtype?: ShipmentIssueSubtype;
  }
) {
  const prescription = await getPrescription(prescriptionId);

  if (!prescription) {
    return null;
  }

  const resolvedAt = new Date().toISOString();
  let nextWorkflowState: PrescriptionWorkflowState = prescription.workflowState;
  let nextReason: PrescriptionWorkflowReason | undefined = prescription.workflowStateReason;
  let workflowNote = input.note?.trim();

  if (
    input.resolution === "tracking_restored" ||
    input.resolution === "redelivery_scheduled" ||
    input.resolution === "pickup_converted"
  ) {
    nextWorkflowState = "pending";
    nextReason = undefined;
  }

  if (input.resolution === "replacement_required" || input.resolution === "returned_to_sender_confirmed") {
    nextWorkflowState = "blocked";
    nextReason = "shipment_exception";
    workflowNote =
      workflowNote || "Shipment recovery needs pharmacist follow-up before this prescription can be completed.";
  }

  if (input.resolution === "patient_action_required") {
    nextWorkflowState = "blocked";
    nextReason = "shipment_exception";
    workflowNote =
      workflowNote || "The patient needs to confirm a delivery step before this shipment can be completed.";
  }

  const patientFacingAsk =
    input.resolution === "patient_action_required"
      ? input.patientFacingAsk?.trim() ||
        "Confirm the delivery instructions, access details, or signature plan needed to complete this shipment."
      : undefined;

  const updatedPrescription = await updatePrescriptionWorkflow(prescriptionId, {
    workflowState: nextWorkflowState,
    reason: nextReason,
    shipmentIssueSubtype: input.shipmentIssueSubtype ?? prescription.shipmentIssueSubtype,
    note: workflowNote,
    patientFacingAsk,
    updatedBy: actorId
  });

  await updatePrescriptionShipmentResolution(prescriptionId, {
    resolution: input.resolution,
    note: input.note?.trim(),
    resolvedAt,
    resolvedBy: actorId
  });

  await publishDomainEvent({
    eventType: "prescription.shipment_resolved",
    aggregateType: "prescription",
    aggregateId: prescriptionId,
    payload: {
      prescriptionId,
      patientId: prescription.patientId,
      shipmentIssueSubtype: input.shipmentIssueSubtype ?? prescription.shipmentIssueSubtype,
      resolution: input.resolution,
      note: input.note?.trim(),
      patientFacingAsk,
      channel: input.channel,
      resolvedAt,
      resolvedBy: actorId
    }
  });

  await recordAuditEvent({
    actorId,
    actorRole,
    action: "prescription.shipment_resolved",
    targetType: "prescription",
    targetId: prescriptionId,
    details: {
      resolution: input.resolution,
      ...(input.channel ? { channel: input.channel } : {}),
      ...(input.note?.trim() ? { note: input.note.trim() } : {}),
      ...(patientFacingAsk ? { patientFacingAsk } : {}),
      ...(input.shipmentIssueSubtype ?? prescription.shipmentIssueSubtype
        ? { shipmentIssueSubtype: input.shipmentIssueSubtype ?? prescription.shipmentIssueSubtype ?? "other" }
        : {}),
      resolvedAt
    }
  });

  return updatedPrescription
    ? {
        ...updatedPrescription,
        shipmentResolution: input.resolution,
        shipmentResolutionNote: input.note?.trim(),
        patientFacingAsk,
        shipmentResolvedAt: resolvedAt,
        shipmentResolvedBy: actorId
      }
    : updatedPrescription;
}

export async function recordPatientResponse(
  prescriptionId: string,
  message: string
) {
  const prescription = await getPrescription(prescriptionId);

  if (!prescription) {
    return null;
  }

  const acceptsPatientPortalReply =
    prescription.workflowStateReason === "patient_response" ||
    prescription.workflowStateReason === "payment_outreach" ||
    (
      prescription.workflowStateReason === "shipment_exception" &&
      prescription.shipmentResolution === "patient_action_required"
    );

  if (!acceptsPatientPortalReply) {
    throw new Error("This prescription is not currently waiting on patient input.");
  }

  const previousWorkflowState = prescription.workflowState;
  const respondedAt = new Date().toISOString();
  const trimmedMessage = message.trim();
  const responseKind =
    prescription.workflowStateReason === "shipment_exception"
      ? "shipment_confirmation"
      : prescription.workflowStateReason === "payment_outreach"
        ? "payment_follow_up"
        : "patient_response";
  const outreachResolutionNote =
    prescription.workflowStateReason === "shipment_exception"
      ? "Patient sent delivery confirmation through the status page."
      : prescription.workflowStateReason === "payment_outreach"
        ? "Patient sent payment follow-up through the status page."
        : "Patient replied through the status page.";

  const updatedPrescription = await updatePrescriptionWorkflow(prescriptionId, {
    workflowState: "pending",
    updatedBy: "patient",
    note: `Patient replied: ${trimmedMessage}`
  });
  await updatePrescriptionOutreachResolution(prescriptionId, {
    resolution: "resolved_after_reply",
    note: outreachResolutionNote,
    resolvedAt: respondedAt,
    resolvedBy: "patient"
  });

  if (updatedPrescription) {
    await publishDomainEvent({
      eventType: "prescription.outreach_resolved",
      aggregateType: "prescription",
      aggregateId: prescriptionId,
        payload: {
          prescriptionId,
          patientId: prescription.patientId,
          resolution: "resolved_after_reply",
          note: outreachResolutionNote,
          channel: "portal",
          resolvedAt: respondedAt,
          resolvedBy: "patient"
      }
    });

    await publishDomainEvent({
      eventType: "prescription.patient_responded",
      aggregateType: "prescription",
      aggregateId: prescriptionId,
        payload: {
          prescriptionId,
          patientId: prescription.patientId,
          previousWorkflowState,
          responseKind,
          message: trimmedMessage,
          respondedAt
        }
      });

    await recordAuditEvent({
      actorId: prescription.patientId,
      actorRole: "user",
        action: "prescription.patient_responded",
        targetType: "prescription",
        targetId: prescriptionId,
        details: {
          previousWorkflowStateReason: prescription.workflowStateReason ?? "",
          previousWorkflowState,
          message: trimmedMessage
        }
      });
  }

  return updatedPrescription;
}

export async function requestRefillForPrescription(
  prescriptionId: string,
  input: {
    dateOfBirth: string;
    quantity: number;
    note: string;
  }
) {
  const prescription = await getPrescription(prescriptionId);

  if (!prescription) {
    return null;
  }

  const patient = await getPatient(prescription.patientId);

  if (!patient) {
    throw new Error("Patient record was not found for this prescription.");
  }

  if (patient.dateOfBirth !== input.dateOfBirth) {
    throw new Error("Date of birth does not match this prescription.");
  }

  const requestedAt = new Date().toISOString();
  const updatedPrescription = await updatePrescriptionRefillRequest(prescriptionId, {
    status: "requested",
    requestedAt,
    requestedQuantity: input.quantity,
    requestNote: input.note.trim(),
    reviewedAt: undefined,
    reviewedBy: undefined
  });

  if (updatedPrescription) {
    await publishDomainEvent({
      eventType: "prescription.refill_requested",
      aggregateType: "prescription",
      aggregateId: prescriptionId,
      payload: {
        prescriptionId,
        patientId: prescription.patientId,
        quantity: input.quantity,
        note: input.note.trim(),
        requestedAt
      }
    });

    await recordAuditEvent({
      actorId: prescription.patientId,
      actorRole: "user",
      action: "prescription.refill_requested",
      targetType: "prescription",
      targetId: prescriptionId,
      details: {
        quantity: String(input.quantity),
        note: input.note.trim(),
        requestedAt
      }
    });
  }

  return updatedPrescription;
}

export async function updatePrescriptionNotificationPreferences(
  prescriptionId: string,
  input: {
    dateOfBirth: string;
    emailEnabled: boolean;
    smsEnabled: boolean;
  }
) {
  const prescription = await getPrescription(prescriptionId);

  if (!prescription) {
    return null;
  }

  const patient = await getPatient(prescription.patientId);

  if (!patient) {
    throw new Error("Patient record was not found for this prescription.");
  }

  if (patient.dateOfBirth !== input.dateOfBirth) {
    throw new Error("Date of birth does not match this prescription.");
  }

  const updatedPatient = await updatePatientNotificationPreferences(patient.id, {
    emailEnabled: input.emailEnabled,
    smsEnabled: input.smsEnabled
  });

  if (updatedPatient) {
    await recordAuditEvent({
      actorId: patient.id,
      actorRole: "user",
      action: "patient.notification_preferences_updated",
      targetType: "prescription",
      targetId: prescriptionId,
      details: {
        emailEnabled: String(updatedPatient.notificationPreferences.emailEnabled),
        smsEnabled: String(updatedPatient.notificationPreferences.smsEnabled)
      }
    });
  }

  return updatedPatient;
}

export async function reviewRefillRequest(
  prescriptionId: string,
  actorId: string,
  actorRole: "pharmacist" | "admin"
) {
  const prescription = await getPrescription(prescriptionId);

  if (!prescription) {
    return null;
  }

  if (prescription.refillRequestStatus !== "requested") {
    throw new Error("This prescription does not have an open refill request.");
  }

  const reviewedAt = new Date().toISOString();
  const updatedPrescription = await updatePrescriptionRefillRequest(prescriptionId, {
    status: "reviewed",
    requestedAt: prescription.refillRequestedAt,
    requestedQuantity: prescription.refillRequestedQuantity,
    requestNote: prescription.refillRequestNote,
    reviewedAt,
    reviewedBy: actorId
  });

  if (updatedPrescription) {
    await publishDomainEvent({
      eventType: "prescription.refill_reviewed",
      aggregateType: "prescription",
      aggregateId: prescriptionId,
      payload: {
        prescriptionId,
        patientId: prescription.patientId,
        reviewedAt,
        reviewedBy: actorId
      }
    });

    await recordAuditEvent({
      actorId,
      actorRole,
      action: "prescription.refill_reviewed",
      targetType: "prescription",
      targetId: prescriptionId,
      details: {
        reviewedAt
      }
    });
  }

  return updatedPrescription;
}

export async function updateShipmentProgressForPrescription(
  prescriptionId: string,
  actorId: string,
  actorRole: "pharmacist" | "admin",
  input: {
    shipmentProgress: ShipmentProgress;
    note?: string;
  }
) {
  const prescription = await getPrescription(prescriptionId);

  if (!prescription) {
    return null;
  }

  if (prescription.status !== "shipped") {
    throw new Error("Shipment progress can only be updated after a prescription is marked as shipped.");
  }

  const updatedAt = new Date().toISOString();
  const updatedPrescription = await updatePrescriptionShipmentProgress(prescriptionId, {
    shipmentProgress: input.shipmentProgress,
    updatedAt
  });

  if (updatedPrescription) {
    await publishDomainEvent({
      eventType: "prescription.shipment_progress_updated",
      aggregateType: "prescription",
      aggregateId: prescriptionId,
      payload: {
        prescriptionId,
        patientId: prescription.patientId,
        shipmentProgress: input.shipmentProgress,
        updatedAt,
        note: input.note?.trim(),
        deliveredAt: input.shipmentProgress === "delivered" ? updatedAt : undefined
      }
    });

    await recordAuditEvent({
      actorId,
      actorRole,
      action: "prescription.shipment_progress_updated",
      targetType: "prescription",
      targetId: prescriptionId,
      details: {
        shipmentProgress: input.shipmentProgress,
        ...(input.note?.trim() ? { note: input.note.trim() } : {}),
        updatedAt
      }
    });
  }

  return updatedPrescription;
}

export async function logOutreachAttempt(
  prescriptionId: string,
  actorId: string,
  actorRole: "pharmacist" | "admin",
  input: {
    channel: OutreachChannel;
    note: string;
  }
) {
  const prescription = await getPrescription(prescriptionId);

  if (!prescription) {
    return null;
  }

  const attemptedAt = new Date().toISOString();

  await publishDomainEvent({
    eventType: "prescription.outreach_attempt_logged",
    aggregateType: "prescription",
    aggregateId: prescriptionId,
    payload: {
      prescriptionId,
      patientId: prescription.patientId,
      channel: input.channel,
      note: input.note.trim(),
      attemptedAt,
      attemptedBy: actorId
    }
  });

  await recordAuditEvent({
    actorId,
    actorRole,
    action: "prescription.outreach_attempt_logged",
    targetType: "prescription",
    targetId: prescriptionId,
    details: {
      channel: input.channel,
      note: input.note.trim(),
      attemptedAt
    }
  });

  return prescription;
}

export async function resolveOutreachWorkflow(
  prescriptionId: string,
  actorId: string,
  actorRole: "pharmacist" | "admin",
  input: {
    resolution: OutreachResolution;
    note?: string;
    channel?: OutreachChannel;
  }
) {
  const prescription = await getPrescription(prescriptionId);

  if (!prescription) {
    return null;
  }

  const resolvedAt = new Date().toISOString();
  let nextWorkflowState: PrescriptionWorkflowState = prescription.workflowState;
  let nextReason: PrescriptionWorkflowReason | undefined = prescription.workflowStateReason;
  let workflowNote = input.note?.trim();

  if (input.resolution === "resolved_after_reply" || input.resolution === "closed_alternate_channel") {
    nextWorkflowState = "pending";
    nextReason = undefined;
  }

  if (input.resolution === "unable_to_reach") {
    nextWorkflowState = "blocked";
    nextReason = "other";
    workflowNote = workflowNote || "Unable to reach patient after outreach attempts. Patient must contact the pharmacy team to continue.";
  }

  const updatedPrescription = await updatePrescriptionWorkflow(prescriptionId, {
    workflowState: nextWorkflowState,
    reason: nextReason,
    note: workflowNote,
    updatedBy: actorId
  });

  await updatePrescriptionOutreachResolution(prescriptionId, {
    resolution: input.resolution,
    note: input.note?.trim(),
    resolvedAt,
    resolvedBy: actorId
  });

  await publishDomainEvent({
    eventType: "prescription.outreach_resolved",
    aggregateType: "prescription",
    aggregateId: prescriptionId,
    payload: {
      prescriptionId,
      patientId: prescription.patientId,
      resolution: input.resolution,
      note: input.note?.trim(),
      channel: input.channel,
      resolvedAt,
      resolvedBy: actorId
    }
  });

  await recordAuditEvent({
    actorId,
    actorRole,
    action: "prescription.outreach_resolved",
    targetType: "prescription",
    targetId: prescriptionId,
    details: {
      resolution: input.resolution,
      ...(input.channel ? { channel: input.channel } : {}),
      ...(input.note?.trim() ? { note: input.note.trim() } : {}),
      resolvedAt
    }
  });

  return updatedPrescription
    ? {
        ...updatedPrescription,
        outreachResolution: input.resolution,
        outreachResolutionNote: input.note?.trim(),
        outreachResolvedAt: resolvedAt,
        outreachResolvedBy: actorId
      }
    : updatedPrescription;
}

export async function assignPrescriptionOwner(
  prescriptionId: string,
  pharmacistId: string,
  assignedPharmacistUsername?: string,
  note?: string
) {
  const before = await getPrescription(prescriptionId);
  const previousOwner = before?.assignedPharmacistUsername;

  if (previousOwner && assignedPharmacistUsername && previousOwner !== assignedPharmacistUsername && !note?.trim()) {
    throw new Error("A reassignment note is required when handing a prescription to another pharmacist.");
  }

  const prescription = await assignPrescription(prescriptionId, assignedPharmacistUsername);

  if (prescription) {
    const nextOwner = prescription.assignedPharmacistUsername;
    const action =
      nextOwner && previousOwner && previousOwner !== nextOwner
        ? "prescription.reassigned"
        : nextOwner
          ? "prescription.claimed"
          : "prescription.released";

    if (action === "prescription.reassigned" && nextOwner && note?.trim()) {
      await publishDomainEvent({
        eventType: "prescription.reassigned",
        aggregateType: "prescription",
        aggregateId: prescriptionId,
        payload: {
          prescriptionId,
          patientId: prescription.patientId,
          medicationName: prescription.medicationName,
          previousOwner: previousOwner ?? "unassigned",
          nextOwner,
          note: note.trim(),
          reassignedAt: new Date().toISOString()
        }
      });
    }

    await recordAuditEvent({
      actorId: pharmacistId,
      actorRole: "pharmacist",
      action,
      targetType: "prescription",
      targetId: prescriptionId,
      details: {
        previousOwner: previousOwner ?? "unassigned",
        nextOwner: nextOwner ?? "unassigned",
        ...(note?.trim() ? { note: note.trim() } : {})
      }
    });
  }

  return prescription;
}

export async function acknowledgePrescriptionHandoff(
  prescriptionId: string,
  actorId: string,
  actorRole: "pharmacist" | "admin"
) {
  const prescription = await getPrescription(prescriptionId);

  if (!prescription) {
    return null;
  }

  const auditEntries = await listAuditEvents();
  const latestHandoff = getLatestHandoffSummary(prescriptionId, auditEntries);

  if (!latestHandoff) {
    throw new Error("No handoff note is waiting to be acknowledged for this prescription.");
  }

  if (actorRole !== "admin" && latestHandoff.nextOwner && latestHandoff.nextOwner !== actorId) {
    throw new Error(`This handoff is currently assigned to ${latestHandoff.nextOwner}.`);
  }

  if (latestHandoff.acknowledgedAt) {
    return prescription;
  }

  await recordAuditEvent({
    actorId,
    actorRole,
    action: "prescription.handoff_acknowledged",
    targetType: "prescription",
    targetId: prescriptionId,
    details: {
      note: latestHandoff.note,
      previousOwner: latestHandoff.previousOwner ?? "unassigned",
      nextOwner: latestHandoff.nextOwner ?? "unassigned"
    }
  });

  return prescription;
}

export async function recordQueueViewed(pharmacistId: string, status?: PrescriptionStatus) {
  await recordAuditEvent({
    actorId: pharmacistId,
    actorRole: "pharmacist",
    action: "pharmacist.queue_viewed",
    targetType: "queue",
    targetId: status ?? "all",
    details: {
      filterStatus: status ?? "all"
    }
  });
}

export async function getAuditTrail(targetId?: string): Promise<AuditLogEntry[]> {
  const entries = await listAuditEvents();
  return targetId ? entries.filter((entry) => entry.targetId === targetId) : entries;
}

export async function getRecentEvents() {
  return listDomainEvents();
}

function getOperationalFamily(item: PharmacistQueueItem): OperationalExceptionFamily | undefined {
  switch (item.prescription.workflowStateReason) {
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
    case "patient_response":
      return "patient_response";
    case "payment_outreach":
      return "outreach";
  }

  if (item.prescription.outreachResolution === "unable_to_reach") {
    return "outreach";
  }

  return undefined;
}

function getFamilySubtypeLabel(item: PharmacistQueueItem, family: OperationalExceptionFamily) {
  switch (family) {
    case "insurance":
      return item.prescription.insuranceIssueSubtype ?? "insurance_issue";
    case "prescriber":
      return item.prescription.prescriberIssueSubtype ?? "provider_question";
    case "inventory":
      return item.prescription.inventoryIssueSubtype ?? "inventory_shortage";
    case "scheduling":
      return item.prescription.schedulingFulfillmentIssueSubtype ?? "fulfillment_delay";
    case "shipment":
      return item.prescription.shipmentIssueSubtype ?? "shipment_exception";
    case "patient_response":
      return "patient_response";
    case "outreach":
      return item.prescription.outreachResolution ?? "payment_outreach";
  }
}

function getOpenAgeHours(item: PharmacistQueueItem) {
  const anchor =
    item.prescription.workflowStateUpdatedAt ??
    item.worklist.dueAt ??
    item.worklist.currentStageStartedAt ??
    item.prescription.createdAt;

  return Math.max(0, (Date.now() - Date.parse(anchor)) / (1000 * 60 * 60));
}

function createBacklogItem(item: PharmacistQueueItem): OperationalAnalyticsBacklogItem {
  return {
    prescriptionId: item.prescription.id,
    patientName: `${item.patient.firstName} ${item.patient.lastName}`.trim(),
    medicationName: item.prescription.medicationName,
    owner: item.prescription.assignedPharmacistUsername,
    status: item.prescription.status,
    workflowState: item.prescription.workflowState,
    workflowReason: item.prescription.workflowStateReason,
    ageHours: getOpenAgeHours(item),
    priority: item.worklist.priority,
    agingBucket: item.worklist.agingBucket
  };
}

function sortByDescendingAge(left: PharmacistQueueItem, right: PharmacistQueueItem) {
  return getOpenAgeHours(right) - getOpenAgeHours(left);
}

function buildTrendBuckets(): OperationalAnalyticsTrendPoint[] {
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - (6 - index));
    return {
      date: date.toISOString().slice(0, 10),
      opened: 0,
      resolved: 0,
      outreachAttempts: 0,
      escalated: 0
    };
  });
}

function buildTrendBucketsForOffset(daysAgoStart: number): OperationalAnalyticsTrendPoint[] {
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - (daysAgoStart - index));
    return {
      date: date.toISOString().slice(0, 10),
      opened: 0,
      resolved: 0,
      outreachAttempts: 0,
      escalated: 0
    };
  });
}

function getTrendDateIndex(points: OperationalAnalyticsTrendPoint[], value: string) {
  return points.findIndex((point) => point.date === value.slice(0, 10));
}

function getEventFamily(event: DomainEvent): OperationalExceptionFamily | undefined {
  switch (event.eventType) {
    case "prescription.workflow_updated":
      switch (event.payload.reason) {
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
        case "patient_response":
          return "patient_response";
        case "payment_outreach":
          return "outreach";
        default:
          return undefined;
      }
    case "prescription.payer_outreach_attempt_logged":
    case "prescription.insurance_resolved":
      return "insurance";
    case "prescription.prescriber_outreach_attempt_logged":
    case "prescription.prescriber_resolved":
      return "prescriber";
    case "prescription.supplier_outreach_attempt_logged":
    case "prescription.inventory_resolved":
      return "inventory";
    case "prescription.scheduling_outreach_attempt_logged":
    case "prescription.scheduling_fulfillment_resolved":
      return "scheduling";
    case "prescription.carrier_outreach_attempt_logged":
    case "prescription.shipment_resolved":
      return "shipment";
    case "prescription.outreach_attempt_logged":
    case "prescription.outreach_resolved":
      return "outreach";
    case "prescription.patient_responded":
    case "prescription.patient_response_reminder_sent":
    case "prescription.patient_response_escalated":
      return "patient_response";
    case "prescription.escalated":
      switch (event.payload.reason) {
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
        case "patient_response":
          return "patient_response";
        case "payment_outreach":
          return "outreach";
        default:
          return undefined;
      }
    default:
      return undefined;
  }
}

function getEventTimestamp(event: DomainEvent) {
  switch (event.eventType) {
    case "prescription.workflow_updated":
      return event.payload.updatedAt;
    case "prescription.payer_outreach_attempt_logged":
    case "prescription.prescriber_outreach_attempt_logged":
    case "prescription.supplier_outreach_attempt_logged":
    case "prescription.scheduling_outreach_attempt_logged":
    case "prescription.carrier_outreach_attempt_logged":
    case "prescription.outreach_attempt_logged":
      return event.payload.attemptedAt;
    case "prescription.insurance_resolved":
    case "prescription.prescriber_resolved":
    case "prescription.inventory_resolved":
    case "prescription.scheduling_fulfillment_resolved":
    case "prescription.shipment_resolved":
    case "prescription.outreach_resolved":
      return event.payload.resolvedAt;
    case "prescription.patient_responded":
      return event.payload.respondedAt;
    case "prescription.patient_response_reminder_sent":
      return event.payload.remindedAt;
    case "prescription.patient_response_escalated":
      return event.payload.escalatedAt;
    case "prescription.escalated":
      return event.payload.escalatedAt;
    default:
      return event.createdAt;
  }
}

function isResolutionEvent(event: DomainEvent) {
  return (
    event.eventType === "prescription.insurance_resolved" ||
    event.eventType === "prescription.prescriber_resolved" ||
    event.eventType === "prescription.inventory_resolved" ||
    event.eventType === "prescription.scheduling_fulfillment_resolved" ||
    event.eventType === "prescription.shipment_resolved" ||
    event.eventType === "prescription.outreach_resolved" ||
    event.eventType === "prescription.patient_responded"
  );
}

function isOutreachAttemptEvent(event: DomainEvent) {
  return (
    event.eventType === "prescription.payer_outreach_attempt_logged" ||
    event.eventType === "prescription.prescriber_outreach_attempt_logged" ||
    event.eventType === "prescription.supplier_outreach_attempt_logged" ||
    event.eventType === "prescription.scheduling_outreach_attempt_logged" ||
    event.eventType === "prescription.carrier_outreach_attempt_logged" ||
    event.eventType === "prescription.outreach_attempt_logged" ||
    event.eventType === "prescription.patient_response_reminder_sent"
  );
}

function isEscalationEvent(event: DomainEvent) {
  return event.eventType === "prescription.escalated" || event.eventType === "prescription.patient_response_escalated";
}

function isOpenedEvent(event: DomainEvent) {
  return (
    event.eventType === "prescription.workflow_updated" &&
    (event.payload.toWorkflowState === "blocked" || event.payload.toWorkflowState === "paused")
  );
}

function getHealthSignal(input: {
  openedLast7Days: number;
  resolvedLast7Days: number;
  openedPrevious7Days: number;
  resolvedPrevious7Days: number;
}) {
  const currentNet = input.openedLast7Days - input.resolvedLast7Days;
  const previousNet = input.openedPrevious7Days - input.resolvedPrevious7Days;
  const resolutionDelta = input.resolvedLast7Days - input.resolvedPrevious7Days;
  const intakeDelta = input.openedLast7Days - input.openedPrevious7Days;

  if (currentNet <= 0 && resolutionDelta > 0) {
    return "improving" as const;
  }

  if (currentNet > previousNet || (currentNet > 0 && resolutionDelta < 0 && intakeDelta >= 0)) {
    return "worsening" as const;
  }

  if (currentNet > 0 || intakeDelta > 0) {
    return "watch" as const;
  }

  return "steady" as const;
}

export async function getOperationalAnalyticsThresholds(): Promise<OperationalAnalyticsAlertThresholds> {
  const settings = await getOperationalSettings();
  return settings.analyticsAlertThresholds;
}

export async function getOperationalAnalyticsThresholdView(): Promise<OperationalAnalyticsThresholdView> {
  return getOperationalAnalyticsThresholdViewFromSettings();
}

export async function getOperationalSettingsView() {
  return getOperationalSettingsViewFromSettings();
}

function buildOperationalThresholdAlerts(
  analytics: OperationalAnalytics,
  thresholds: OperationalAnalyticsAlertThresholds
) {
  const alerts: Array<{ key: string; message: string }> = [];
  const shipmentSummary = analytics.summaryByFamily.find((family) => family.family === "shipment");

  if (
    shipmentSummary &&
    shipmentSummary.totalOpen >= thresholds.shipmentHealthMinimumOpenCount &&
    thresholds.shipmentHealthSignals.includes(shipmentSummary.healthSignal as typeof thresholds.shipmentHealthSignals[number])
  ) {
    alerts.push({
      key: "shipment-health",
      message: `Shipment exception trend is ${shipmentSummary.healthSignal}. Open shipments: ${shipmentSummary.totalOpen}. Net 7-day change: ${shipmentSummary.netChangeLast7Days}.`
    });
  }

  if (analytics.backlog.blockedCount >= thresholds.blockedBacklogCount) {
    alerts.push({
      key: "blocked-backlog",
      message: `Blocked backlog alert: ${analytics.backlog.blockedCount} prescription${analytics.backlog.blockedCount === 1 ? "" : "s"} currently need intervention.`
    });
  }

  for (const hotspot of analytics.hotspots.pharmacists.filter(
    (item) =>
      item.activeCount >= thresholds.ownerOverloadActiveCount ||
      item.blockedCount >= thresholds.ownerOverloadBlockedCount ||
      item.overdueCount >= thresholds.ownerOverloadOverdueCount ||
      item.patientReplyCount >= thresholds.ownerOverloadPatientReplyCount
  )) {
    alerts.push({
      key: `owner-overload-${hotspot.owner}`,
      message: `Owner overload alert for ${hotspot.owner}: active ${hotspot.activeCount}, blocked ${hotspot.blockedCount}, overdue ${hotspot.overdueCount}, patient replies ${hotspot.patientReplyCount}.`
    });
  }

  return alerts;
}

export async function getOperationalAnalytics(input?: {
  queue?: PharmacistQueueItem[];
  events?: DomainEvent[];
  auditEntries?: AuditLogEntry[];
}): Promise<OperationalAnalytics> {
  const queue = input?.queue ?? (await getPharmacistQueue());
  const events = input?.events ?? (await listDomainEvents());
  const auditEntries = input?.auditEntries ?? (await listAuditEvents());
  const familyOrder: OperationalExceptionFamily[] = [
    "insurance",
    "prescriber",
    "inventory",
    "scheduling",
    "shipment",
    "outreach",
    "patient_response"
  ];
  const openFamilyItems = queue
    .map((item) => ({ item, family: getOperationalFamily(item) }))
    .filter((entry): entry is { item: PharmacistQueueItem; family: OperationalExceptionFamily } => Boolean(entry.family));
  const summaryByFamily: OperationalAnalyticsFamilySummary[] = familyOrder.map((family) => {
    const items = openFamilyItems.filter((entry) => entry.family === family).map((entry) => entry.item);
    const familyEvents = events.filter((event) => getEventFamily(event) === family);
    const patientActionRequiredCount = items.filter((item) => {
      switch (family) {
        case "insurance":
          return item.insuranceResolution?.resolution === "patient_action_required";
        case "prescriber":
          return item.prescriberResolution?.resolution === "patient_action_required";
        case "inventory":
          return item.inventoryResolution?.resolution === "patient_action_required";
        case "scheduling":
          return item.schedulingFulfillmentResolution?.resolution === "patient_action_required";
        case "shipment":
          return item.shipmentResolution?.resolution === "patient_action_required";
        case "outreach":
          return item.outreachResolution?.resolution === "unable_to_reach";
        case "patient_response":
          return Boolean(item.patientResponseFollowUp);
      }
    }).length;
    const recentResolved = familyEvents.filter((event) => {
      const age = Date.now() - Date.parse(getEventTimestamp(event));
      return age <= 7 * 24 * 60 * 60 * 1000 && isResolutionEvent(event);
    }).length;
    const previousResolved = familyEvents.filter((event) => {
      const age = Date.now() - Date.parse(getEventTimestamp(event));
      return age > 7 * 24 * 60 * 60 * 1000 && age <= 14 * 24 * 60 * 60 * 1000 && isResolutionEvent(event);
    }).length;
    const newLast7Days = familyEvents.filter((event) => {
      const age = Date.now() - Date.parse(getEventTimestamp(event));
      return age <= 7 * 24 * 60 * 60 * 1000 && isOpenedEvent(event);
    }).length;
    const newPrevious7Days = familyEvents.filter((event) => {
      const age = Date.now() - Date.parse(getEventTimestamp(event));
      return age > 7 * 24 * 60 * 60 * 1000 && age <= 14 * 24 * 60 * 60 * 1000 && isOpenedEvent(event);
    }).length;
    const netChangeLast7Days = newLast7Days - recentResolved;
    const resolutionDelta = recentResolved - previousResolved;
    const intakeDelta = newLast7Days - newPrevious7Days;
    const healthSignal = getHealthSignal({
      openedLast7Days: newLast7Days,
      resolvedLast7Days: recentResolved,
      openedPrevious7Days: newPrevious7Days,
      resolvedPrevious7Days: previousResolved
    });
    const oldestOpenAgeHours = items.length > 0 ? Math.max(...items.map(getOpenAgeHours)) : undefined;

    return {
      family,
      label: analyticsFamilyLabels[family],
      totalOpen: items.length,
      pending: items.filter((item) => item.prescription.workflowState === "pending").length,
      inProgress: items.filter((item) => item.prescription.workflowState === "in_progress").length,
      paused: items.filter((item) => item.prescription.workflowState === "paused").length,
      blocked: items.filter((item) => item.prescription.workflowState === "blocked").length,
      awaitingExternalCount: items.filter((item) => item.worklist.awaitingExternalResponse).length,
      patientActionRequiredCount,
      resolvedLast7Days: recentResolved,
      resolvedPrevious7Days: previousResolved,
      newLast7Days,
      newPrevious7Days,
      netChangeLast7Days,
      resolutionDelta,
      intakeDelta,
      healthSignal,
      ...(oldestOpenAgeHours !== undefined ? { oldestOpenAgeHours } : {})
    };
  });
  const trends: OperationalAnalyticsTrend[] = familyOrder.map((family) => {
    const points = buildTrendBuckets();
    const previousPoints = buildTrendBucketsForOffset(13);

    for (const event of events) {
      if (getEventFamily(event) !== family) {
        continue;
      }

      const timestamp = getEventTimestamp(event);
      const dateIndex = getTrendDateIndex(points, timestamp);
      const previousDateIndex = getTrendDateIndex(previousPoints, timestamp);

      if (dateIndex >= 0) {
        if (isOpenedEvent(event)) {
          points[dateIndex].opened += 1;
        }

        if (isResolutionEvent(event)) {
          points[dateIndex].resolved += 1;
        }

        if (isOutreachAttemptEvent(event)) {
          points[dateIndex].outreachAttempts += 1;
        }

        if (isEscalationEvent(event)) {
          points[dateIndex].escalated += 1;
        }
      }

      if (previousDateIndex >= 0) {
        if (isOpenedEvent(event)) {
          previousPoints[previousDateIndex].opened += 1;
        }

        if (isResolutionEvent(event)) {
          previousPoints[previousDateIndex].resolved += 1;
        }
      }
    }

    const openedLast7Days = points.reduce((total, point) => total + point.opened, 0);
    const resolvedLast7Days = points.reduce((total, point) => total + point.resolved, 0);
    const openedPrevious7Days = previousPoints.reduce((total, point) => total + point.opened, 0);
    const resolvedPrevious7Days = previousPoints.reduce((total, point) => total + point.resolved, 0);
    const netChangeLast7Days = openedLast7Days - resolvedLast7Days;
    const netChangePrevious7Days = openedPrevious7Days - resolvedPrevious7Days;

    return {
      family,
      label: analyticsFamilyLabels[family],
      openedLast7Days,
      resolvedLast7Days,
      outreachAttemptsLast7Days: points.reduce((total, point) => total + point.outreachAttempts, 0),
      escalatedLast7Days: points.reduce((total, point) => total + point.escalated, 0),
      openedPrevious7Days,
      resolvedPrevious7Days,
      netChangeLast7Days,
      netChangePrevious7Days,
      healthSignal: getHealthSignal({
        openedLast7Days,
        resolvedLast7Days,
        openedPrevious7Days,
        resolvedPrevious7Days
      }),
      points
    };
  });
  const reasonCounts = openFamilyItems.reduce<Record<string, OperationalAnalyticsHotspot>>((summary, entry) => {
    const key = `${entry.family}:${getFamilySubtypeLabel(entry.item, entry.family)}`;
    const existing = summary[key];

    if (existing) {
      existing.count += 1;
      return summary;
    }

    summary[key] = {
      family: entry.family,
      label: getFamilySubtypeLabel(entry.item, entry.family).replaceAll("_", " "),
      count: 1
    };
    return summary;
  }, {});
  const ownerCounts = queue.reduce<Record<string, OperationalAnalyticsOwnerHotspot>>((summary, item) => {
    const owner = item.prescription.assignedPharmacistUsername;

    if (!owner) {
      return summary;
    }

    const bucket = summary[owner] ?? {
      owner,
      activeCount: 0,
      blockedCount: 0,
      overdueCount: 0,
      patientReplyCount: 0
    };

    if (item.worklist.executionBucket === "active") {
      bucket.activeCount += 1;
    }

    if (item.prescription.workflowState === "blocked") {
      bucket.blockedCount += 1;
    }

    if (item.worklist.agingBucket === "overdue") {
      bucket.overdueCount += 1;
    }

    if (item.worklist.patientResponseNeedsReview) {
      bucket.patientReplyCount += 1;
    }

    summary[owner] = bucket;
    return summary;
  }, {});

  void auditEntries;

  return {
    generatedAt: new Date().toISOString(),
    summaryByFamily,
    backlog: {
      blockedCount: queue.filter((item) => item.prescription.workflowState === "blocked").length,
      pausedCount: queue.filter((item) => item.prescription.workflowState === "paused").length,
      shipmentExceptionCount: queue.filter((item) => getOperationalFamily(item) === "shipment").length,
      unownedActiveCount: queue.filter(
        (item) => item.worklist.executionBucket === "active" && !item.prescription.assignedPharmacistUsername
      ).length,
      overdueActiveCount: queue.filter(
        (item) => item.worklist.executionBucket === "active" && item.worklist.agingBucket === "overdue"
      ).length,
      watchAwaitingExternalCount: queue.filter(
        (item) => item.worklist.executionBucket === "watch" && item.worklist.awaitingExternalResponse
      ).length,
      oldestBlocked: queue
        .filter((item) => item.prescription.workflowState === "blocked")
        .sort(sortByDescendingAge)
        .slice(0, 5)
        .map(createBacklogItem),
      oldestPaused: queue
        .filter((item) => item.prescription.workflowState === "paused")
        .sort(sortByDescendingAge)
        .slice(0, 5)
        .map(createBacklogItem),
      oldestShipmentExceptions: queue
        .filter((item) => getOperationalFamily(item) === "shipment")
        .sort(sortByDescendingAge)
        .slice(0, 5)
        .map(createBacklogItem)
    },
    trends,
    hotspots: {
      exceptionReasons: Object.values(reasonCounts)
        .sort((left, right) => right.count - left.count || left.label.localeCompare(right.label))
        .slice(0, 6),
      pharmacists: Object.values(ownerCounts)
        .sort(
          (left, right) =>
            right.blockedCount - left.blockedCount ||
            right.overdueCount - left.overdueCount ||
            right.activeCount - left.activeCount
        )
        .slice(0, 5)
    }
  };
}

export async function runOperationalEscalationSweep(actorId: string) {
  const queue = await getPharmacistQueue();
  const events = await listDomainEvents();
  const settings = await getOperationalSettings();
  const escalated: PharmacistQueueItem[] = [];
  const reminded: PharmacistQueueItem[] = [];
  const responseEscalated: PharmacistQueueItem[] = [];

  for (const item of queue) {
    const exceptionFamily = getExceptionFamilyFromReason(item.prescription.workflowStateReason);
    const effectiveWorkflowPolicy = getEffectiveWorkflowPolicy(settings.workflowPolicy, exceptionFamily);

    if (item.prescription.status === "shipped") {
      continue;
    }

    if (item.worklist.executionBucket === "watch" && item.prescription.workflowStateUpdatedAt) {
      const workflowAgeHours =
        (Date.now() - Date.parse(item.prescription.workflowStateUpdatedAt)) / (1000 * 60 * 60);
      const escalationKind =
        item.prescription.workflowState === "blocked" &&
        workflowAgeHours >= effectiveWorkflowPolicy.escalationPolicy.staleBlockedHours
          ? "stale_blocked"
          : item.prescription.workflowState === "paused" &&
              workflowAgeHours >= effectiveWorkflowPolicy.escalationPolicy.stalePausedHours
            ? "stale_paused"
            : null;

      if (escalationKind) {
        const alreadyEscalated = events.some(
          (event) =>
            event.eventType === "prescription.escalated" &&
            event.aggregateId === item.prescription.id &&
            event.payload.escalationKind === escalationKind &&
            event.payload.workflowUpdatedAt === item.prescription.workflowStateUpdatedAt
        );

        if (!alreadyEscalated) {
          await publishDomainEvent({
            eventType: "prescription.escalated",
            aggregateType: "prescription",
            aggregateId: item.prescription.id,
            payload: {
              prescriptionId: item.prescription.id,
              patientId: item.prescription.patientId,
              workflowState: item.prescription.workflowState,
              escalationKind,
              reason: item.prescription.workflowStateReason,
              note: item.prescription.workflowStateNote,
              workflowUpdatedAt: item.prescription.workflowStateUpdatedAt,
              escalatedAt: new Date().toISOString()
            }
          });

          await recordAuditEvent({
            actorId,
            actorRole: "admin",
            action: "prescription.workflow_updated",
            targetType: "prescription",
            targetId: item.prescription.id,
            details: {
              escalationKind,
              workflowState: item.prescription.workflowState,
              workflowUpdatedAt: item.prescription.workflowStateUpdatedAt
            }
          });

          escalated.push(item);
        }
      }
    }

    if (!item.patientResponseFollowUp || !item.prescription.workflowStateUpdatedAt) {
      continue;
    }

    const now = Date.now();
    if (
      item.patientResponseFollowUp.nextReminderAt &&
      Date.parse(item.patientResponseFollowUp.nextReminderAt) <= now
    ) {
      await publishDomainEvent({
        eventType: "prescription.patient_response_reminder_sent",
        aggregateType: "prescription",
        aggregateId: item.prescription.id,
        payload: {
          prescriptionId: item.prescription.id,
          patientId: item.prescription.patientId,
          workflowUpdatedAt: item.prescription.workflowStateUpdatedAt,
          reminderNumber: item.patientResponseFollowUp.reminderCount + 1,
          remindedAt: new Date().toISOString()
        }
      });

      await recordAuditEvent({
        actorId,
        actorRole: "admin",
        action: "prescription.patient_response_reminder_sent",
        targetType: "prescription",
        targetId: item.prescription.id,
        details: {
          workflowUpdatedAt: item.prescription.workflowStateUpdatedAt,
          reminderNumber: String(item.patientResponseFollowUp.reminderCount + 1)
        }
      });

      reminded.push(item);
    }

    const alreadyEscalatedPatientResponse = Boolean(item.patientResponseFollowUp.escalatedAt);
    if (
      !alreadyEscalatedPatientResponse &&
      item.patientResponseFollowUp.waitingAgeHours >= effectiveWorkflowPolicy.patientResponseAutomation.escalationHours
    ) {
      await publishDomainEvent({
        eventType: "prescription.patient_response_escalated",
        aggregateType: "prescription",
        aggregateId: item.prescription.id,
        payload: {
          prescriptionId: item.prescription.id,
          patientId: item.prescription.patientId,
          workflowUpdatedAt: item.prescription.workflowStateUpdatedAt,
          reminderCount: item.patientResponseFollowUp.reminderCount,
          escalatedAt: new Date().toISOString()
        }
      });

      await recordAuditEvent({
        actorId,
        actorRole: "admin",
        action: "prescription.patient_response_escalated",
        targetType: "prescription",
        targetId: item.prescription.id,
        details: {
          workflowUpdatedAt: item.prescription.workflowStateUpdatedAt,
          reminderCount: String(item.patientResponseFollowUp.reminderCount)
        }
      });

      responseEscalated.push(item);
    }
  }

  const analytics = await getOperationalAnalytics({
    queue: await getPharmacistQueue(),
    events: await listDomainEvents(),
    auditEntries: await listAuditEvents()
  });
  const thresholds = await getOperationalAnalyticsThresholds();
  const dayKey = new Date().toISOString().slice(0, 10);
  const thresholdAlerts = buildOperationalThresholdAlerts(analytics, thresholds);
  const deliveredThresholdAlerts: string[] = [];

  for (const alert of thresholdAlerts) {
    const generated = await notifyActiveAdmins({
      eventKey: `analytics-threshold:${dayKey}:${alert.key}`,
      sourceEventType: "operations.analytics_threshold",
      message: alert.message
    });

    if (generated.length > 0) {
      deliveredThresholdAlerts.push(alert.message);
    }
  }

  return {
    staleWorkflowEscalations: escalated,
    patientResponseReminders: reminded,
    patientResponseEscalations: responseEscalated,
    analyticsThresholdAlerts: deliveredThresholdAlerts
  };
}

export async function getPrescriptionTimeline(prescriptionId: string): Promise<PrescriptionStatusHistoryEntry[]> {
  const events = await listDomainEvents();
  return events
    .filter(
      (event): event is Extract<typeof event, { eventType: "prescription.created" | "prescription.status_changed" }> =>
        event.aggregateId === prescriptionId &&
        (event.eventType === "prescription.created" || event.eventType === "prescription.status_changed")
    )
    .map((event) =>
      event.eventType === "prescription.created"
        ? {
            status: "received" as const,
            occurredAt: event.payload.createdAt
          }
        : {
            status: event.payload.toStatus,
            occurredAt: event.payload.updatedAt,
            note: event.payload.note
          }
    )
    .sort((left, right) => Date.parse(left.occurredAt) - Date.parse(right.occurredAt));
}

export async function getPatientPrescriptionTimeline(
  prescriptionId: string
): Promise<PatientPrescriptionTimelineEntry[]> {
  const events = await listDomainEvents();

  return events
    .filter(
      (
        event
      ): event is Extract<
        DomainEvent,
        {
          eventType:
            | "prescription.created"
            | "prescription.status_changed"
            | "prescription.workflow_updated"
            | "prescription.shipment_progress_updated"
            | "prescription.carrier_outreach_attempt_logged"
            | "prescription.shipment_resolved"
            | "prescription.refill_requested"
            | "prescription.refill_reviewed"
            | "prescription.patient_responded"
            | "prescription.patient_response_reminder_sent"
            | "prescription.patient_response_escalated";
        }
      > =>
        event.aggregateId === prescriptionId &&
        (
          event.eventType === "prescription.created" ||
          event.eventType === "prescription.status_changed" ||
          event.eventType === "prescription.workflow_updated" ||
          event.eventType === "prescription.shipment_progress_updated" ||
          event.eventType === "prescription.carrier_outreach_attempt_logged" ||
          event.eventType === "prescription.shipment_resolved" ||
          event.eventType === "prescription.refill_requested" ||
          event.eventType === "prescription.refill_reviewed" ||
          event.eventType === "prescription.patient_responded" ||
          event.eventType === "prescription.patient_response_reminder_sent" ||
          event.eventType === "prescription.patient_response_escalated"
        )
    )
    .map((event): PatientPrescriptionTimelineEntry => {
      switch (event.eventType) {
        case "prescription.created":
          return {
            kind: "status",
            occurredAt: event.payload.createdAt,
            title: "Prescription received",
            description: patientStatusCopy.received,
            status: "received"
          };
        case "prescription.status_changed":
          return {
            kind: "status",
            occurredAt: event.payload.updatedAt,
            title: patientStatusCopy[event.payload.toStatus],
            description: patientStatusCopy[event.payload.toStatus],
            status: event.payload.toStatus,
            note: event.payload.note
          };
        case "prescription.workflow_updated": {
          const workflowReason = event.payload.reason as PrescriptionWorkflowReason | undefined;
          const delayCopy = getPatientDelayCopy({
            workflowState: event.payload.toWorkflowState,
            reason: workflowReason
          });

          return {
            kind: "workflow",
            occurredAt: event.payload.updatedAt,
            title: getPatientWorkflowUpdateTitle(workflowReason),
            description:
              delayCopy ??
              getPatientWorkflowStateCopy({
                workflowState: event.payload.toWorkflowState,
                reason: workflowReason
              }),
            workflowState: event.payload.toWorkflowState,
            reason: workflowReason,
            note: event.payload.note
          };
        }
        case "prescription.shipment_progress_updated":
          return {
            kind: "shipment_progress",
            occurredAt: event.payload.updatedAt,
            title: getPatientShipmentProgressLabel(event.payload.shipmentProgress),
            description:
              getPatientShipmentProgressCopy(event.payload.shipmentProgress) ??
              "Shipment progress was updated.",
            shipmentProgress: event.payload.shipmentProgress,
            note: event.payload.note
          };
        case "prescription.carrier_outreach_attempt_logged":
          return {
            kind: "carrier_outreach",
            occurredAt: event.payload.attemptedAt,
            title: "Carrier outreach logged",
            description: `The pharmacy team contacted the delivery carrier to keep this shipment moving.`,
            channel: event.payload.channel,
            shipmentIssueSubtype: event.payload.shipmentIssueSubtype,
            note: event.payload.note
          };
        case "prescription.shipment_resolved":
          return {
            kind: "shipment_resolution",
            occurredAt: event.payload.resolvedAt,
            title: `${getPatientShipmentResolutionLabel(event.payload.resolution)} update`,
            description:
              getPatientShipmentDelayDetail({
                reason: "shipment_exception",
                shipmentIssueSubtype: event.payload.shipmentIssueSubtype,
                shipmentResolution: event.payload.resolution
              }) ?? "The pharmacy team recorded a shipment recovery update.",
            resolution: event.payload.resolution,
            shipmentIssueSubtype: event.payload.shipmentIssueSubtype,
            channel: event.payload.channel,
            note: event.payload.note
          };
        case "prescription.refill_requested":
          return {
            kind: "refill_requested",
            occurredAt: event.payload.requestedAt,
            title: "Refill requested",
            description: `A refill request for quantity ${event.payload.quantity} was sent to the pharmacy team.`,
            quantity: event.payload.quantity,
            note: event.payload.note
          };
        case "prescription.refill_reviewed":
          return {
            kind: "refill_reviewed",
            occurredAt: event.payload.reviewedAt,
            title: "Refill reviewed",
            description: `The pharmacy team reviewed the refill request.`,
            reviewedBy: event.payload.reviewedBy
          };
        case "prescription.patient_responded":
          return {
            kind: "patient_response",
            occurredAt: event.payload.respondedAt,
            title:
              event.payload.responseKind === "shipment_confirmation"
                ? "Delivery confirmation received"
                : event.payload.responseKind === "payment_follow_up"
                  ? "Payment update received"
                  : "Patient response received",
            description:
              event.payload.responseKind === "shipment_confirmation"
                ? "Your delivery confirmation was sent to the pharmacy team for review."
                : event.payload.responseKind === "payment_follow_up"
                  ? "Your payment update was sent to the pharmacy team for review."
                  : "Your response was sent to the pharmacy team for review.",
            responseKind: event.payload.responseKind,
            message: event.payload.message
          };
        case "prescription.patient_response_reminder_sent":
          return {
            kind: "patient_response_reminder",
            occurredAt: event.payload.remindedAt,
            title: `Reminder ${event.payload.reminderNumber} sent`,
            description:
              event.payload.reminderNumber === 1
                ? "The pharmacy team sent a reminder asking for your response."
                : `The pharmacy team sent reminder ${event.payload.reminderNumber} asking for your response.`,
            reminderNumber: event.payload.reminderNumber
          };
        case "prescription.patient_response_escalated":
          return {
            kind: "patient_response_escalated",
            occurredAt: event.payload.escalatedAt,
            title: "Follow-up escalated",
            description:
              event.payload.reminderCount > 0
                ? `The pharmacy team escalated follow-up after ${event.payload.reminderCount} reminder${event.payload.reminderCount === 1 ? "" : "s"}.`
                : "The pharmacy team escalated follow-up so the request can keep moving.",
            reminderCount: event.payload.reminderCount
          };
      }
    })
    .sort((left, right) => Date.parse(left.occurredAt) - Date.parse(right.occurredAt));
}

export async function getProviderPrescriptionTimeline(
  prescriptionId: string
): Promise<ProviderPrescriptionTimelineEntry[]> {
  const events = await listDomainEvents();

  return events
    .filter(
      (
        event
      ): event is Extract<
        DomainEvent,
        {
          eventType:
            | "prescription.provider_received"
            | "prescription.provider_responded"
            | "prescription.status_changed"
            | "prescription.workflow_updated"
            | "prescription.prescriber_outreach_attempt_logged"
            | "prescription.prescriber_resolved";
        }
      > =>
        event.aggregateId === prescriptionId &&
        (
          event.eventType === "prescription.provider_received" ||
          event.eventType === "prescription.provider_responded" ||
          event.eventType === "prescription.status_changed" ||
          event.eventType === "prescription.prescriber_outreach_attempt_logged" ||
          event.eventType === "prescription.prescriber_resolved" ||
          (event.eventType === "prescription.workflow_updated" && event.payload.reason === "provider_question")
        )
    )
    .map((event): ProviderPrescriptionTimelineEntry => {
      switch (event.eventType) {
        case "prescription.provider_received":
          return {
            kind: "provider_received",
            occurredAt: event.payload.receivedAt,
            sourceChannel: event.payload.sourceChannel,
            sourceLabel: event.payload.sourceLabel,
            externalReferenceId: event.payload.externalReferenceId
          };
        case "prescription.provider_responded":
          return {
            kind: "provider_response",
            occurredAt: event.payload.respondedAt,
            recipientAddress: event.payload.recipientAddress,
            message: event.payload.message,
            responseChannel: event.payload.responseChannel
          };
        case "prescription.status_changed":
          return {
            kind: "status",
            occurredAt: event.payload.updatedAt,
            status: event.payload.toStatus,
            note: event.payload.note
          };
        case "prescription.workflow_updated":
          return {
            kind: "provider_question",
            occurredAt: event.payload.updatedAt,
            workflowState: event.payload.toWorkflowState,
            issueSubtype: event.payload.prescriberIssueSubtype as PrescriberIssueSubtype | undefined,
            note: event.payload.note,
            updatedBy: event.payload.updatedBy
          };
        case "prescription.prescriber_outreach_attempt_logged":
          return {
            kind: "provider_outreach",
            occurredAt: event.payload.attemptedAt,
            channel: event.payload.channel,
            issueSubtype: event.payload.prescriberIssueSubtype,
            note: event.payload.note,
            attemptedBy: event.payload.attemptedBy
          };
        case "prescription.prescriber_resolved":
          return {
            kind: "provider_resolution",
            occurredAt: event.payload.resolvedAt,
            resolution: event.payload.resolution,
            issueSubtype: event.payload.prescriberIssueSubtype,
            note: event.payload.note,
            resolvedBy: event.payload.resolvedBy,
            channel: event.payload.channel
          };
      }
    })
    .sort((left, right) => Date.parse(left.occurredAt) - Date.parse(right.occurredAt));
}

export async function buildPrescriptionStatusView(
  prescriptionId: string
): Promise<PrescriptionStatusView | null> {
  const prescription = await getPrescriptionStatus(prescriptionId);

  if (!prescription) {
    return null;
  }

  const patient = await getPatient(prescription.patientId);

  if (!patient) {
    return null;
  }

  return {
    prescription,
    patient,
    history: await getPrescriptionTimeline(prescriptionId),
    timeline: await getPatientPrescriptionTimeline(prescriptionId),
    patientResponseFollowUp:
      prescription.workflowStateReason === "patient_response" &&
      (prescription.workflowState === "paused" || prescription.workflowState === "blocked")
        ? (await getPharmacistQueue()).find((item) => item.prescription.id === prescriptionId)?.patientResponseFollowUp
        : undefined
  };
}

export async function lookupProviderPrescriptionStatus(
  token: string
): Promise<ProviderPrescriptionStatusView | null> {
  const access = verifyProviderAccessToken(token);

  if (!access) {
    throw new Error("Provider status link is invalid or expired.");
  }

  const prescription = await getPrescriptionStatus(access.prescriptionId);

  if (!prescription) {
    return null;
  }

  if (prescription.sourceMetadata?.originatorRole !== "prescriber") {
    throw new Error("Provider status link is no longer valid for this prescription.");
  }

  const providerEmail =
    prescription.sourceMetadata.prescriber?.email?.trim().toLowerCase() ||
    prescription.sourceMetadata.prescriber?.ehrMailbox?.trim().toLowerCase();

  if (!providerEmail || providerEmail !== access.recipientAddress) {
    throw new Error("Provider status link is no longer valid for this contact.");
  }

  return {
    prescription: {
      id: prescription.id,
      medicationName: prescription.medicationName,
      status: prescription.status,
      createdAt: prescription.createdAt,
      workflowState: prescription.workflowState,
      workflowStateReason: prescription.workflowStateReason,
      workflowStateNote: prescription.workflowStateNote,
      workflowStateUpdatedAt: prescription.workflowStateUpdatedAt,
      prescriberIssueSubtype: prescription.prescriberIssueSubtype,
      prescriberResolution: prescription.prescriberResolution,
      prescriberResolutionNote: prescription.prescriberResolutionNote,
      prescriberResolvedAt: prescription.prescriberResolvedAt,
      sourceMetadata: prescription.sourceMetadata
    },
    provider: {
      recipientAddress: access.recipientAddress,
      prescriberName: prescription.sourceMetadata.prescriber?.prescriberName,
      practiceName: prescription.sourceMetadata.prescriber?.practiceName,
      expiresAt: access.expiresAt
    },
    timeline: await getProviderPrescriptionTimeline(prescription.id)
  };
}

export async function submitProviderResponse(
  token: string,
  input: {
    message: string;
  }
) {
  const access = verifyProviderAccessToken(token);

  if (!access) {
    throw new Error("Provider status link is invalid or expired.");
  }

  const prescription = await getPrescriptionStatus(access.prescriptionId);

  if (!prescription) {
    return null;
  }

  if (prescription.sourceMetadata?.originatorRole !== "prescriber") {
    throw new Error("Provider status link is no longer valid for this prescription.");
  }

  const providerEmail =
    prescription.sourceMetadata.prescriber?.email?.trim().toLowerCase() ||
    prescription.sourceMetadata.prescriber?.ehrMailbox?.trim().toLowerCase();

  if (!providerEmail || providerEmail !== access.recipientAddress) {
    throw new Error("Provider status link is no longer valid for this contact.");
  }

  const trimmedMessage = input.message.trim();
  const respondedAt = new Date().toISOString();

  await publishDomainEvent({
    eventType: "prescription.provider_responded",
    aggregateType: "prescription",
    aggregateId: prescription.id,
    payload: {
      prescriptionId: prescription.id,
      patientId: prescription.patientId,
      recipientAddress: access.recipientAddress,
      message: trimmedMessage,
      respondedAt,
      responseChannel: "provider_portal"
    }
  });

  await recordAuditEvent({
    actorId: access.recipientAddress,
    actorRole: "user",
    action: "prescription.provider_responded",
    targetType: "prescription",
    targetId: prescription.id,
    details: {
      recipientAddress: access.recipientAddress,
      responseChannel: "provider_portal",
      message: trimmedMessage
    }
  });

  return prescription;
}

export async function lookupPatientPrescriptionStatus(
  prescriptionId: string,
  dateOfBirth: string
): Promise<PrescriptionStatusView | null> {
  const statusView = await buildPrescriptionStatusView(prescriptionId);

  if (!statusView) {
    return null;
  }

  if (statusView.patient.dateOfBirth !== dateOfBirth) {
    throw new Error("Date of birth does not match this prescription.");
  }

  return statusView;
}

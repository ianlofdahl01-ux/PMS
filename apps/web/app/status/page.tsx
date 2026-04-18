import {
  getPatientDelayCopy,
  getPatientCarrierOutreachChannelLabel,
  getPatientInsuranceDelayDetail,
  getPatientInventoryDelayDetail,
  getPatientPrescriberDelayDetail,
  getPatientShipmentIssueSubtypeLabel,
  getPatientSchedulingDelayDetail,
  getPatientShipmentProgressLabel,
  getPatientShipmentProgressCopy,
  getPatientShipmentResolutionLabel,
  getPatientShipmentDelayDetail,
  getPatientWorkflowStateCopy,
  getPatientWorkflowUpdateTitle,
  patientStatusCopy,
  type PatientPrescriptionTimelineEntry,
  type PrescriptionStatusView
} from "../../../../packages/shared-contracts/src";
import {
  lookupPrescriptionStatus,
  reopenRecentPrescription,
  submitPatientResponse,
  submitRefillRequest,
  updateNotificationPreferences
} from "./actions";
import { getRecentPrescriptionLookups, getStoredStatusAccess, hasStoredStatusAccess } from "./access";
import {
  formatStatusErrorMessage,
  formatStatusSuccessMessage
} from "./feedback.mjs";
import { buildCurrentPatientAction } from "./action-required.mjs";
import {
  buildPriorityTimelineFocus,
  buildStatusPageHref,
  buildTimelineBadge,
  buildTimelineChapterSummary,
  buildTimelineChapters,
  buildTimelineHighlights,
  buildTimelineMeta,
  buildTimelineShortTitle,
  isTimelineChapterId,
  timelineFilterLabel
} from "./timeline.mjs";

const milestoneOrder: PrescriptionStatusView["prescription"]["status"][] = [
  "received",
  "under_review",
  "payment_pending",
  "ready_for_fulfillment",
  "shipped"
];

const milestoneLabel: Record<PrescriptionStatusView["prescription"]["status"], string> = {
  received: "Received",
  under_review: "Pharmacist review",
  payment_pending: "Payment check",
  ready_for_fulfillment: "Ready to fill",
  shipped: "Shipped"
};

type TimelineChapterId = "progress" | "refill" | "shipment_recovery" | "delivery";

type TimelineChapter = {
  id: TimelineChapterId;
  title: string;
  description: string;
  entries: PatientPrescriptionTimelineEntry[];
  highlighted?: boolean;
};

type TimelineChapterSummary = {
  currentIssue: string;
  latestAction: string;
  nextStep: string;
  requiresPatientAction: boolean;
};

type TimelineHighlight = {
  id: string;
  eyebrow: string;
  badge: string;
  title: string;
  detail: string;
  meta: string;
  highlighted?: boolean;
};

type PriorityTimelineFocus = {
  chapterId: TimelineChapterId;
  chapterTitle: string;
  badge: string;
  currentIssue: string;
  latestAction: string;
  nextStep: string;
  requiresPatientAction: boolean;
};

function formatDateTime(value: string) {
  return new Date(value).toLocaleString();
}

function formatDate(value: string) {
  return new Date(value).toLocaleDateString();
}

function addDays(value: string, days: number) {
  return new Date(Date.parse(value) + days * 24 * 60 * 60 * 1000);
}

function buildTrackingUrl(carrier?: string, trackingNumber?: string) {
  if (!carrier || !trackingNumber) {
    return null;
  }

  const normalizedCarrier = carrier.trim().toLowerCase();
  const encodedTrackingNumber = encodeURIComponent(trackingNumber.trim());

  if (!encodedTrackingNumber) {
    return null;
  }

  if (normalizedCarrier.includes("ups")) {
    return `https://www.ups.com/track?tracknum=${encodedTrackingNumber}`;
  }

  if (normalizedCarrier.includes("fedex")) {
    return `https://www.fedex.com/fedextrack/?trknbr=${encodedTrackingNumber}`;
  }

  if (normalizedCarrier.includes("usps")) {
    return `https://tools.usps.com/go/TrackConfirmAction?tLabels=${encodedTrackingNumber}`;
  }

  return null;
}

function buildShipmentCopy(statusView: PrescriptionStatusView) {
  const latestEntry = statusView.history[statusView.history.length - 1];

  if (!latestEntry) {
    return null;
  }

  if (statusView.prescription.status === "shipped") {
    const shipmentProgressCopy = getPatientShipmentProgressCopy(statusView.prescription.shipmentProgress);
    const estimatedArrival = statusView.prescription.estimatedDeliveryDate
      ? new Date(statusView.prescription.estimatedDeliveryDate).toLocaleDateString()
      : addDays(latestEntry.occurredAt, 2).toLocaleDateString();
    return {
      title: "Delivery outlook",
      body: shipmentProgressCopy
        ? `${shipmentProgressCopy} Estimated arrival: ${estimatedArrival}.`
        : `Shipment is in motion. Estimated arrival: ${estimatedArrival}.`,
      detail: `Last movement recorded ${formatDateTime(
        statusView.prescription.shipmentProgressUpdatedAt ??
          statusView.prescription.shippedAt ??
          latestEntry.occurredAt
      )}.`
    };
  }

  if (statusView.prescription.status === "ready_for_fulfillment") {
    const estimatedShip = addDays(latestEntry.occurredAt, 1).toLocaleDateString();
    return {
      title: "Fulfillment outlook",
      body: `The pharmacy team has approved this prescription for fulfillment.`,
      detail: `Expected shipment handoff by ${estimatedShip} if no new issues appear.`
    };
  }

    return {
      title: "Latest update",
      body: patientStatusCopy[statusView.prescription.status],
      detail: `Last recorded change: ${formatDateTime(latestEntry.occurredAt)}.`
    };
  }

function buildShipmentRecoveryCopy(statusView: PrescriptionStatusView) {
  const { prescription, timeline } = statusView;

  if (prescription.workflowStateReason !== "shipment_exception" && !prescription.shipmentResolution) {
    return null;
  }

  const latestShipmentResolution = [...timeline]
    .reverse()
    .find((entry): entry is Extract<PatientPrescriptionTimelineEntry, { kind: "shipment_resolution" }> => entry.kind === "shipment_resolution");
  const latestCarrierOutreach = [...timeline]
    .reverse()
    .find((entry): entry is Extract<PatientPrescriptionTimelineEntry, { kind: "carrier_outreach" }> => entry.kind === "carrier_outreach");

  return {
    title: "Delivery issue recovery",
    body:
      getPatientShipmentDelayDetail({
        reason: "shipment_exception",
        shipmentIssueSubtype: prescription.shipmentIssueSubtype,
        shipmentResolution: prescription.shipmentResolution
      }) ?? "The pharmacy team is actively working through a delivery problem with this shipment.",
    detail: latestShipmentResolution
      ? `Latest recovery update: ${latestShipmentResolution.title} on ${formatDateTime(latestShipmentResolution.occurredAt)}.`
      : prescription.shipmentResolvedAt
        ? `Latest shipment update posted ${formatDateTime(prescription.shipmentResolvedAt)}.`
        : prescription.workflowStateUpdatedAt
          ? `Shipment issue under review since ${formatDateTime(prescription.workflowStateUpdatedAt)}.`
          : "A pharmacist is reviewing the shipment issue now.",
    support: latestCarrierOutreach
      ? `Most recent carrier follow-up used ${getPatientCarrierOutreachChannelLabel(latestCarrierOutreach.channel)} on ${formatDateTime(latestCarrierOutreach.occurredAt)}.`
      : "Carrier follow-up details will appear here as soon as the pharmacy team posts them."
  };
}

function buildDelayCopy(statusView: PrescriptionStatusView) {
  if (statusView.prescription.outreachResolution === "unable_to_reach") {
    return {
      title: "Contact needed",
      body: "The pharmacy team still needs information from you before this prescription can continue.",
      detail: "Please contact the pharmacy team directly so they can reopen the request."
    };
  }

  const delayCopy = getPatientDelayCopy({
    workflowState: statusView.prescription.workflowState,
    reason: statusView.prescription.workflowStateReason
  });

  if (!delayCopy) {
    return null;
  }

  return {
    title: getPatientWorkflowUpdateTitle(statusView.prescription.workflowStateReason),
    body: delayCopy,
    detail:
      getPatientInsuranceDelayDetail({
        reason: statusView.prescription.workflowStateReason,
        insuranceIssueSubtype: statusView.prescription.insuranceIssueSubtype,
        insuranceResolution: statusView.prescription.insuranceResolution
      }) ??
      getPatientPrescriberDelayDetail({
        reason: statusView.prescription.workflowStateReason,
        prescriberIssueSubtype: statusView.prescription.prescriberIssueSubtype,
        prescriberResolution: statusView.prescription.prescriberResolution
      }) ??
      getPatientInventoryDelayDetail({
        reason: statusView.prescription.workflowStateReason,
        inventoryIssueSubtype: statusView.prescription.inventoryIssueSubtype,
        inventoryResolution: statusView.prescription.inventoryResolution
      }) ??
      getPatientSchedulingDelayDetail({
        reason: statusView.prescription.workflowStateReason,
        schedulingFulfillmentIssueSubtype: statusView.prescription.schedulingFulfillmentIssueSubtype,
        schedulingFulfillmentResolution: statusView.prescription.schedulingFulfillmentResolution
      }) ??
      getPatientShipmentDelayDetail({
        reason: statusView.prescription.workflowStateReason,
        shipmentIssueSubtype: statusView.prescription.shipmentIssueSubtype,
        shipmentResolution: statusView.prescription.shipmentResolution
      }) ??
      (statusView.prescription.workflowStateUpdatedAt
        ? `Last updated ${formatDateTime(statusView.prescription.workflowStateUpdatedAt)}.`
        : "The pharmacy team will post another update here as soon as work can continue.")
  };
}

function buildNextStepCopy(statusView: PrescriptionStatusView) {
  const { prescription } = statusView;

  const delayCopy = getPatientDelayCopy({
    workflowState: prescription.workflowState,
    reason: prescription.workflowStateReason
  });

  if (delayCopy) {
    if (prescription.outreachResolution === "unable_to_reach") {
      return {
        title: "What you can do",
        body: "Contact the pharmacy team directly. Once they hear from you, they can reopen and continue the prescription."
      };
    }

    if (prescription.workflowStateReason === "patient_response") {
      return {
        title: "What you can do",
        body: "Reply below or follow up with the pharmacy team directly. Once your response is received, the prescription can move forward again."
      };
    }

    return {
      title: "What happens next",
      body:
        prescription.workflowStateReason === "insurance_issue"
          ? prescription.insuranceResolution === "patient_action_required"
            ? "The pharmacy team may need updated coverage details from you. If you have new insurance information, contact the pharmacy team so they can continue."
            : "The pharmacy team is working through the coverage delay and will update this page as soon as the prescription can move forward."
          : prescription.workflowStateReason === "provider_question"
            ? prescription.prescriberResolution === "patient_action_required"
              ? "The pharmacy team may need you to contact your prescriber before the prescription can continue."
              : "The pharmacy team is working through the prescriber delay and will update this page as soon as the prescription can move forward."
          : prescription.workflowStateReason === "inventory_shortage"
            ? prescription.inventoryResolution === "patient_action_required"
              ? "The pharmacy team may need to review alternate fill options with you before the prescription can continue."
              : "The pharmacy team is working through the inventory delay and will update this page as soon as the prescription can move forward."
          : prescription.workflowStateReason === "fulfillment_delay"
            ? prescription.schedulingFulfillmentResolution === "patient_action_required"
              ? "The pharmacy team may need one more delivery or pickup confirmation from you before the prescription can continue."
              : "The pharmacy team is coordinating fulfillment timing and will update this page as soon as the prescription can move forward."
          : prescription.workflowStateReason === "shipment_exception"
            ? prescription.shipmentResolution === "patient_action_required"
              ? "The pharmacy team may need one more delivery confirmation from you before this shipment can be completed."
              : "The pharmacy team is working through a shipment issue and will update this page as soon as delivery can continue."
          : "The pharmacy team is tracking this delay and will update this page as soon as the prescription can move forward."
    };
  }

  if (prescription.status === "shipped") {
    return {
      title: "Delivery support",
      body: prescription.trackingNumber
        ? "Use the tracking number in your shipment details when checking delivery progress with the carrier."
        : "Your order is on the way. Reach out to the pharmacy team if you need delivery help."
    };
  }

  if (prescription.status === "ready_for_fulfillment") {
    return {
      title: "What happens next",
      body: "The pharmacy team is preparing the order for handoff. Shipment details will appear here once a label is created."
    };
  }

  return {
    title: "What happens next",
    body: "Pharmacists can continue moving this request through review, payment, fulfillment, and shipment from the internal queue."
  };
}

function buildPatientOutreachCopy(statusView: PrescriptionStatusView) {
  const followUp = statusView.patientResponseFollowUp;

  if (!followUp) {
    return null;
  }

  return {
    title: "Follow-up plan",
    body:
      followUp.reminderCount > 0
        ? `The pharmacy team has already sent ${followUp.reminderCount} reminder${followUp.reminderCount === 1 ? "" : "s"} asking for your response.`
        : "The pharmacy team is still waiting for your response and will keep following up if needed.",
    detail: followUp.escalatedAt
      ? `This request was escalated internally on ${formatDateTime(followUp.escalatedAt)} so the team can continue follow-up.`
      : followUp.nextReminderAt
        ? `Next reminder scheduled for ${formatDateTime(followUp.nextReminderAt)} if no response is received first.`
        : "No additional automated reminders are scheduled right now."
  };
}

function buildRefillCopy(statusView: PrescriptionStatusView) {
  const { prescription } = statusView;

  if (!prescription.refillRequestStatus || !prescription.refillRequestedAt) {
    return null;
  }

  if (prescription.refillRequestStatus === "requested") {
    return {
      title: "Refill request received",
      body: `The pharmacy team received your refill request for quantity ${prescription.refillRequestedQuantity ?? prescription.quantity}.`,
      detail: `Requested ${formatDateTime(prescription.refillRequestedAt)}${prescription.refillRequestNote ? ` | ${prescription.refillRequestNote}` : ""}`
    };
  }

  return {
    title: "Refill request under review",
    body: `The pharmacy team acknowledged your refill request for quantity ${prescription.refillRequestedQuantity ?? prescription.quantity}.`,
    detail: `Requested ${formatDateTime(prescription.refillRequestedAt)} | reviewed ${formatDateTime(prescription.refillReviewedAt ?? prescription.refillRequestedAt)}${prescription.refillReviewedBy ? ` by ${prescription.refillReviewedBy}` : ""}`
  };
}


type StatusPageProps = {
  searchParams?: Promise<{
    patientName?: string;
    prescriptionId?: string;
    medicationName?: string;
    submitted?: string;
    updated?: string;
    action?: string;
    errorAction?: string;
    error?: string;
    responseKind?: string;
    timelineChapter?: string;
  }>;
};

async function loadPrescriptionStatus(
  prescriptionId: string,
  dateOfBirth: string
): Promise<PrescriptionStatusView | null> {
  const response = await fetch(`${process.env.API_BASE_URL ?? "http://localhost:4000"}/patient-prescriptions/lookup`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      prescriptionId,
      dateOfBirth
    }),
    cache: "no-store"
  });

  if (!response.ok) {
    return null;
  }

  return (await response.json()) as PrescriptionStatusView;
}

export default async function StatusPage({ searchParams }: StatusPageProps) {
  const resolvedSearchParams = await searchParams;
  const prescriptionId = resolvedSearchParams?.prescriptionId;
  const requestedPatientName = resolvedSearchParams?.patientName;
  const medicationName = resolvedSearchParams?.medicationName;
  const submitted = resolvedSearchParams?.submitted === "1";
  const updated = resolvedSearchParams?.updated === "1";
  const action = resolvedSearchParams?.action;
  const errorAction = resolvedSearchParams?.errorAction;
  const errorDetail = resolvedSearchParams?.error;
  const responseKind = resolvedSearchParams?.responseKind;
  const requestedTimelineChapter = isTimelineChapterId(resolvedSearchParams?.timelineChapter)
    ? (resolvedSearchParams?.timelineChapter as TimelineChapterId)
    : undefined;
  const storedDateOfBirth = prescriptionId ? await getStoredStatusAccess(prescriptionId) : undefined;
  const recentLookups = await getRecentPrescriptionLookups();
  const quickReopenAccess = await Promise.all(
    recentLookups.map(async (entry) => ({
      prescriptionId: entry.prescriptionId,
      hasAccess: await hasStoredStatusAccess(entry.prescriptionId)
    }))
  );
  const quickReopenById = quickReopenAccess.reduce<Record<string, boolean>>((summary, entry) => {
    summary[entry.prescriptionId] = entry.hasAccess;
    return summary;
  }, {});
  const statusView =
    prescriptionId && storedDateOfBirth ? await loadPrescriptionStatus(prescriptionId, storedDateOfBirth) : null;
  const prescription = statusView?.prescription ?? null;
  const patient = statusView?.patient ?? null;
  const patientName = requestedPatientName ?? (patient ? `${patient.firstName} ${patient.lastName}` : "Patient");
  const latestEntry = statusView?.history[statusView.history.length - 1];
  const latestTimelineEntry = statusView?.timeline[statusView.timeline.length - 1];
  const latestTimelineNote =
    latestTimelineEntry && "note" in latestTimelineEntry ? latestTimelineEntry.note : undefined;
  const shipmentCopy = statusView ? buildShipmentCopy(statusView) : null;
  const shipmentRecoveryCopy = statusView ? buildShipmentRecoveryCopy(statusView) : null;
  const delayCopy = statusView ? buildDelayCopy(statusView) : null;
  const nextStepCopy = statusView ? buildNextStepCopy(statusView) : null;
  const patientOutreachCopy = statusView ? buildPatientOutreachCopy(statusView) : null;
  const refillCopy = statusView ? buildRefillCopy(statusView) : null;
  const currentPatientAction = statusView ? buildCurrentPatientAction(statusView) : null;
  const timelineChapters = (statusView ? buildTimelineChapters(statusView) : []) as TimelineChapter[];
  const visibleTimelineChapters = requestedTimelineChapter
    ? timelineChapters.filter((chapter) => chapter.id === requestedTimelineChapter)
    : timelineChapters;
  const timelineHighlights = buildTimelineHighlights(visibleTimelineChapters, formatDateTime) as TimelineHighlight[];
  const priorityTimelineFocus = buildPriorityTimelineFocus(timelineChapters) as PriorityTimelineFocus | null;
  const trackingUrl = prescription
    ? buildTrackingUrl(prescription.shipmentCarrier, prescription.trackingNumber)
    : null;
  const successMessage =
    submitted
      ? `Intake submitted for ${medicationName ?? "the requested medication"}. Save prescription ID ${prescriptionId} if you want to look this record up later. This prescription will also appear in your recent lookups on this device.`
      : updated
        ? formatStatusSuccessMessage(action, prescriptionId, responseKind)
        : null;
  const errorMessage = errorAction
    ? formatStatusErrorMessage(errorAction, prescriptionId, errorDetail, responseKind)
    : null;

  return (
    <main className="shell">
      <section className="panel">
        <p className="eyebrow">Status Tracking</p>
        <h1>{patientName}&apos;s prescription status</h1>
        {successMessage ? <p className="successCopy">{successMessage}</p> : null}
        {errorMessage ? <p className="errorCopy">{errorMessage}</p> : null}
        {prescription ? (
          <div className="timeline">
            <article className="timelineItem">
              <h2>Last update summary</h2>
              <p>{delayCopy?.body ?? shipmentCopy?.body}</p>
              <p>{delayCopy?.detail ?? shipmentCopy?.detail}</p>
              {latestTimelineNote ? <p>Latest workflow note: {latestTimelineNote}</p> : null}
            </article>
            {priorityTimelineFocus ? (
              <article
                className={`timelineItem unreadAlertItem${priorityTimelineFocus.requiresPatientAction ? " actionRequiredItem" : " spotlightCard"}`}
              >
                <h2>{priorityTimelineFocus.requiresPatientAction ? "You may need to act" : "Needs attention now"}</h2>
                <p className="eyebrow">
                  {priorityTimelineFocus.chapterTitle} | {priorityTimelineFocus.badge}
                </p>
                <p>{priorityTimelineFocus.currentIssue}</p>
                <p>{priorityTimelineFocus.latestAction}</p>
                <p>{priorityTimelineFocus.nextStep}</p>
                <p>
                  <a
                    href={buildStatusPageHref({
                      prescriptionId,
                      patientName,
                      medicationName,
                      submitted,
                      updated,
                      action,
                      errorAction,
                      error: errorDetail,
                      responseKind,
                      timelineChapter: priorityTimelineFocus.chapterId
                    })}
                  >
                    Open this chapter
                  </a>
                </p>
              </article>
            ) : null}
            {currentPatientAction ? (
              <article className="timelineItem unreadAlertItem actionRequiredItem">
                <h2>{currentPatientAction.title}</h2>
                <p className="eyebrow">{currentPatientAction.eyebrow}</p>
                <p>{currentPatientAction.summary}</p>
                <p>{currentPatientAction.detail}</p>
                {"responseReceived" in currentPatientAction ? (
                  <p>Last message received: {currentPatientAction.responseReceived}</p>
                ) : null}
                <p className="actionCardLinkRow">
                  <a
                    href={buildStatusPageHref({
                      prescriptionId,
                      patientName,
                      medicationName,
                      submitted,
                      updated,
                      action,
                      errorAction,
                      error: errorDetail,
                      responseKind,
                      timelineChapter: currentPatientAction.timelineChapter
                    })}
                  >
                    Open relevant updates
                  </a>
                </p>
                {"responseLabel" in currentPatientAction ? (
                  <form action={submitPatientResponse} className="form">
                    <input type="hidden" name="prescriptionId" value={prescription.id} />
                    <input type="hidden" name="patientName" value={patientName} />
                    <input type="hidden" name="responseKind" value={currentPatientAction.kind} />
                    <label>
                      {currentPatientAction.responseLabel}
                      <textarea
                        name="message"
                        rows={4}
                        placeholder={currentPatientAction.responsePlaceholder}
                      />
                    </label>
                    <button type="submit">{currentPatientAction.submitLabel}</button>
                  </form>
                ) : null}
              </article>
            ) : null}
            {delayCopy ? (
              <article className="timelineItem unreadAlertItem">
                <h2>{delayCopy.title}</h2>
                <p>{delayCopy.body}</p>
                <p>{delayCopy.detail}</p>
              </article>
            ) : null}
            {prescription.workflowStateReason === "inventory_shortage" ||
            prescription.inventoryIssueSubtype ||
            prescription.inventoryResolution ? (
              <article className="timelineItem">
                <h2>Inventory review</h2>
                <p>
                  {getPatientInventoryDelayDetail({
                    reason: prescription.workflowStateReason,
                    inventoryIssueSubtype: prescription.inventoryIssueSubtype,
                    inventoryResolution: prescription.inventoryResolution
                  }) ?? "The pharmacy team is still working through a supply issue before this prescription can continue."}
                </p>
                {prescription.inventoryResolvedAt ? <p>Last inventory update: {formatDateTime(prescription.inventoryResolvedAt)}</p> : null}
              </article>
            ) : null}
            {prescription.workflowStateReason === "fulfillment_delay" ||
            prescription.schedulingFulfillmentIssueSubtype ||
            prescription.schedulingFulfillmentResolution ? (
              <article className="timelineItem">
                <h2>Delivery planning</h2>
                <p>
                  {getPatientSchedulingDelayDetail({
                    reason: prescription.workflowStateReason,
                    schedulingFulfillmentIssueSubtype: prescription.schedulingFulfillmentIssueSubtype,
                    schedulingFulfillmentResolution: prescription.schedulingFulfillmentResolution
                  }) ?? "The pharmacy team is still coordinating delivery or pickup details before this prescription can continue."}
                </p>
                {prescription.schedulingFulfillmentResolvedAt ? (
                  <p>Last scheduling update: {formatDateTime(prescription.schedulingFulfillmentResolvedAt)}</p>
                ) : null}
              </article>
            ) : null}
            {prescription.workflowStateReason === "shipment_exception" ||
            prescription.shipmentIssueSubtype ||
            prescription.shipmentResolution ? (
              <article className="timelineItem">
                <h2>{shipmentRecoveryCopy?.title ?? "Shipment issue"}</h2>
                <p>{shipmentRecoveryCopy?.body ?? getPatientShipmentDelayDetail({
                  reason: prescription.workflowStateReason,
                  shipmentIssueSubtype: prescription.shipmentIssueSubtype,
                  shipmentResolution: prescription.shipmentResolution
                }) ?? "The pharmacy team is still working through a shipment issue before this delivery can be completed."}</p>
                {shipmentRecoveryCopy?.detail ? <p>{shipmentRecoveryCopy.detail}</p> : null}
                {shipmentRecoveryCopy?.support ? <p>{shipmentRecoveryCopy.support}</p> : null}
                {prescription.shipmentIssueSubtype ? (
                  <p>Current delivery issue: {getPatientShipmentIssueSubtypeLabel(prescription.shipmentIssueSubtype)}.</p>
                ) : null}
                {prescription.shipmentResolvedAt ? <p>Last shipment update: {formatDateTime(prescription.shipmentResolvedAt)}</p> : null}
              </article>
            ) : null}
            {patientOutreachCopy ? (
              <article className="timelineItem">
                <h2>{patientOutreachCopy.title}</h2>
                <p>{patientOutreachCopy.body}</p>
                <p>{patientOutreachCopy.detail}</p>
              </article>
            ) : null}
            {refillCopy ? (
              <article className={`timelineItem${prescription.refillRequestStatus === "requested" ? " unreadAlertItem" : ""}`}>
                <h2>{refillCopy.title}</h2>
                <p>{refillCopy.body}</p>
                <p>{refillCopy.detail}</p>
              </article>
            ) : null}
            {patient ? (
              <article className="timelineItem">
                <h2>Notification preferences</h2>
                <p>
                  Email updates: {patient.notificationPreferences.emailEnabled ? "On" : "Off"} | Text updates:{" "}
                  {patient.notificationPreferences.smsEnabled ? "On" : "Off"}
                </p>
                <p>Update these settings any time if you want the pharmacy team to contact you differently.</p>
                <form action={updateNotificationPreferences} className="form">
                  <input type="hidden" name="prescriptionId" value={prescription.id} />
                  <input type="hidden" name="patientName" value={patientName} />
                  <input type="hidden" name="dateOfBirth" value={patient.dateOfBirth} />
                  <label>
                    <input
                      name="emailEnabled"
                      type="checkbox"
                      defaultChecked={patient.notificationPreferences.emailEnabled}
                    />
                    Email me prescription updates
                  </label>
                  <label>
                    <input
                      name="smsEnabled"
                      type="checkbox"
                      defaultChecked={patient.notificationPreferences.smsEnabled}
                    />
                    Text me prescription updates
                  </label>
                  <button type="submit">Save preferences</button>
                </form>
              </article>
            ) : null}
            {prescription.workflowStateReason === "insurance_issue" ||
            prescription.insuranceIssueSubtype ||
            prescription.insuranceResolution ? (
              <article className="timelineItem">
                <h2>Coverage update</h2>
                <p>
                  {getPatientInsuranceDelayDetail({
                    reason: prescription.workflowStateReason,
                    insuranceIssueSubtype: prescription.insuranceIssueSubtype,
                    insuranceResolution: prescription.insuranceResolution
                  }) ?? "The pharmacy team is still working with your plan before this prescription can continue."}
                </p>
                {prescription.insuranceResolvedAt ? <p>Last coverage update: {formatDateTime(prescription.insuranceResolvedAt)}</p> : null}
              </article>
            ) : null}
            {prescription.workflowStateReason === "provider_question" ||
            prescription.prescriberIssueSubtype ||
            prescription.prescriberResolution ? (
              <article className="timelineItem">
                <h2>Prescriber update</h2>
                <p>
                  {getPatientPrescriberDelayDetail({
                    reason: prescription.workflowStateReason,
                    prescriberIssueSubtype: prescription.prescriberIssueSubtype,
                    prescriberResolution: prescription.prescriberResolution
                  }) ?? "The pharmacy team is still waiting on information from your prescriber before this prescription can continue."}
                </p>
                {prescription.prescriberResolvedAt ? <p>Last prescriber update: {formatDateTime(prescription.prescriberResolvedAt)}</p> : null}
              </article>
            ) : null}
            <article className="timelineItem">
              <h2>Prescription ID</h2>
              <p>{prescription.id}</p>
            </article>
            <article className="timelineItem">
              <h2>Medication</h2>
              <p>{prescription.medicationName}</p>
            </article>
            {(prescription.shipmentCarrier || prescription.trackingNumber || prescription.estimatedDeliveryDate) ? (
              <article className="timelineItem">
                <h2>Shipment details</h2>
                {prescription.shipmentCarrier ? <p>Carrier: {prescription.shipmentCarrier}</p> : null}
                {prescription.trackingNumber ? (
                  <p>
                    Tracking:{" "}
                    {trackingUrl ? (
                      <a href={trackingUrl} target="_blank" rel="noreferrer">
                        {prescription.trackingNumber}
                      </a>
                    ) : (
                      prescription.trackingNumber
                    )}
                  </p>
                ) : null}
                {prescription.estimatedDeliveryDate ? (
                  <p>Estimated delivery: {new Date(prescription.estimatedDeliveryDate).toLocaleDateString()}</p>
                ) : null}
                {prescription.shipmentProgress ? (
                  <p>
                    Shipment progress: {getPatientShipmentProgressLabel(prescription.shipmentProgress)}
                    {prescription.shipmentProgressUpdatedAt
                      ? ` | updated ${formatDateTime(prescription.shipmentProgressUpdatedAt)}`
                      : ""}
                  </p>
                ) : null}
                {prescription.deliveredAt ? <p>Delivered at: {formatDateTime(prescription.deliveredAt)}</p> : null}
                {prescription.shippedAt ? <p>Shipped at: {formatDateTime(prescription.shippedAt)}</p> : null}
                {prescription.status === "shipped" && prescription.trackingNumber ? (
                  <p>Keep this tracking number handy if you need to check delivery progress or contact support.</p>
                ) : null}
              </article>
            ) : null}
            <article className="timelineItem">
              <h2>Current status</h2>
              <p>{prescription.status}</p>
              <p>{patientStatusCopy[prescription.status]}</p>
              {delayCopy ? (
                <p className="mutedCopy">
                  {getPatientWorkflowStateCopy({
                    workflowState: prescription.workflowState,
                    reason: prescription.workflowStateReason
                  })}
                </p>
              ) : null}
            </article>
            <article className="timelineItem">
              <h2>{shipmentCopy?.title ?? "Milestones"}</h2>
              <div className="milestoneList">
                {milestoneOrder.map((status) => {
                  const reachedIndex = milestoneOrder.indexOf(prescription.status);
                  const statusIndex = milestoneOrder.indexOf(status);
                  const matchingHistory = statusView?.history.findLast((entry) => entry.status === status);
                  const state =
                    statusIndex < reachedIndex
                      ? "complete"
                      : statusIndex === reachedIndex
                        ? "current"
                        : "upcoming";

                  return (
                    <article className={`milestoneCard milestone-${state}`} key={status}>
                      <p className="eyebrow">{milestoneLabel[status]}</p>
                      <h2>{status}</h2>
                      <p>{patientStatusCopy[status]}</p>
                      <p>{matchingHistory ? formatDateTime(matchingHistory.occurredAt) : "Not reached yet"}</p>
                    </article>
                  );
                })}
              </div>
            </article>
            <article className="timelineItem">
              <h2>Key updates</h2>
              <p>
                Most recent first, grouped into the main chapters below
                {requestedTimelineChapter ? ` for ${timelineFilterLabel[requestedTimelineChapter].toLowerCase()}.` : "."}
              </p>
              <p>
                <a
                  href={buildStatusPageHref({
                    prescriptionId,
                    patientName,
                    medicationName,
                    submitted,
                    updated,
                    action,
                    errorAction,
                    error: errorDetail
                    ,responseKind
                  })}
                >
                  All updates
                </a>
                {timelineChapters.map((chapter) => (
                  <span key={chapter.id}>
                    {" | "}
                    <a
                      href={buildStatusPageHref({
                        prescriptionId,
                        patientName,
                        medicationName,
                        submitted,
                        updated,
                        action,
                        errorAction,
                        error: errorDetail,
                        responseKind,
                        timelineChapter: chapter.id
                      })}
                    >
                      {timelineFilterLabel[chapter.id]} ({chapter.entries.length})
                    </a>
                  </span>
                ))}
              </p>
              <div className="timeline">
                {timelineHighlights.map((highlight) => (
                  <article
                    className={`timelineItem${highlight.highlighted ? " unreadAlertItem" : ""}`}
                    key={highlight.id}
                  >
                    <p className="eyebrow">
                      {highlight.eyebrow} | {highlight.badge}
                    </p>
                    <h2>{highlight.title}</h2>
                    <p>{highlight.detail}</p>
                    <p>{highlight.meta}</p>
                  </article>
                ))}
              </div>
            </article>
            <article className="timelineItem">
              <h2>Prescription timeline</h2>
              <p>
                Each chapter is shown most recent first so active refill and delivery work are easier to scan.
                {requestedTimelineChapter ? ` Showing ${timelineFilterLabel[requestedTimelineChapter].toLowerCase()} only.` : ""}
              </p>
              <div className="timeline">
                {visibleTimelineChapters.map((chapter) => (
                  <article
                    className={`timelineItem${chapter.highlighted ? " unreadAlertItem" : ""}`}
                    key={chapter.id}
                  >
                    <h2>{chapter.title}</h2>
                    <p>{chapter.description}</p>
                    {(() => {
                      const summary = buildTimelineChapterSummary(chapter, prescription) as TimelineChapterSummary | null;

                      if (!summary) {
                        return null;
                      }

                      return (
                        <>
                          <p className={summary.requiresPatientAction ? "chapterSummaryLine actionSummaryLine" : "chapterSummaryLine"}>
                            <strong>Current issue:</strong> {summary.currentIssue}
                          </p>
                          <p className="chapterSummaryLine"><strong>Latest action:</strong> {summary.latestAction}</p>
                          <p
                            className={summary.requiresPatientAction ? "chapterSummaryLine actionSummaryLine" : "chapterSummaryLine"}
                          >
                            <strong>{summary.requiresPatientAction ? "What you can do:" : "What happens next:"}</strong>{" "}
                            {summary.nextStep}
                          </p>
                        </>
                      );
                    })()}
                    <div className="timeline">
                      {chapter.entries.map((entry, index) => (
                        <article className="timelineItem" key={`${chapter.id}-${entry.kind}-${entry.occurredAt}-${index}`}>
                          <p className="eyebrow">{buildTimelineBadge(entry)}</p>
                          <h2>{buildTimelineShortTitle(entry)}</h2>
                          <p>{formatDateTime(entry.occurredAt)}</p>
                          <p>{entry.description}</p>
                          <p>{buildTimelineMeta(entry)}</p>
                          {entry.kind === "patient_response" ? <p>Message: {entry.message}</p> : null}
                          {entry.kind === "refill_requested" ? <p>Request note: {entry.note}</p> : null}
                          {"note" in entry && entry.note && entry.kind !== "refill_requested" ? (
                            <p>Workflow note: {entry.note}</p>
                          ) : null}
                        </article>
                      ))}
                    </div>
                  </article>
                ))}
              </div>
            </article>
            <article className="timelineItem">
              <h2>{nextStepCopy?.title ?? "What happens next"}</h2>
              <p>{nextStepCopy?.body}</p>
            </article>
            {prescription.refillRequestStatus !== "requested" ? (
              <article className="timelineItem">
                <h2>Request a refill</h2>
                <p>Use your date of birth to confirm this prescription before sending a refill request to the pharmacy team.</p>
                <form action={submitRefillRequest} className="form">
                  <input type="hidden" name="prescriptionId" value={prescription.id} />
                  <input type="hidden" name="patientName" value={patientName} />
                  <label>
                    Date of birth
                    <input name="dateOfBirth" type="date" />
                  </label>
                  <label>
                    Refill quantity
                    <input name="quantity" type="number" min="1" defaultValue={String(prescription.quantity)} />
                  </label>
                  <label>
                    Refill note
                    <textarea
                      name="note"
                      rows={3}
                      placeholder="Example: I need the next refill before I travel next week."
                    />
                  </label>
                  <button type="submit">Request refill</button>
                </form>
              </article>
            ) : null}
            <article className="timelineItem">
              <h2>Pharmacist notes</h2>
              <p>{prescription.notes}</p>
            </article>
            {recentLookups.length > 0 ? (
              <article className="timelineItem">
                <h2>Recent prescriptions</h2>
                <p>Use date of birth verification to reopen any recent prescription from this device.</p>
                <div className="timeline">
                  {recentLookups.map((entry) => (
                    <article className="timelineItem" key={entry.prescriptionId}>
                      <h2>{entry.medicationName}</h2>
                      <p>
                        {entry.patientName} | {entry.prescriptionId}
                      </p>
                      <p>Last opened {formatDateTime(entry.lastViewedAt)}</p>
                      {entry.prescriptionId === prescription.id ? <p>Currently open.</p> : null}
                      {entry.prescriptionId !== prescription.id && quickReopenById[entry.prescriptionId] ? (
                        <form action={reopenRecentPrescription} className="form">
                          <input type="hidden" name="prescriptionId" value={entry.prescriptionId} />
                          <button type="submit">Reopen now</button>
                        </form>
                      ) : null}
                    </article>
                  ))}
                </div>
              </article>
            ) : null}
          </div>
        ) : (
          <div className="timeline">
            <article className="timelineItem">
              <h2>Look up a prescription</h2>
              <p>Enter a prescription ID and date of birth to verify this prescription before loading the live status.</p>
              <form action={lookupPrescriptionStatus} className="form">
                <label>
                  Prescription ID
                  <input
                    name="prescriptionId"
                    type="text"
                    defaultValue={prescriptionId ?? ""}
                    placeholder="rx_..."
                  />
                </label>
                <label>
                  Date of birth
                  <input name="dateOfBirth" type="date" />
                </label>
                <button type="submit">Load status</button>
              </form>
            </article>
            {recentLookups.length > 0 ? (
              <article className="timelineItem">
                <h2>Recent prescriptions</h2>
                <p>Reopen a recent prescription right away, or verify it again with date of birth if needed.</p>
                <div className="timeline">
                  {recentLookups.map((entry) => (
                    <article className="timelineItem" key={entry.prescriptionId}>
                      <h2>{entry.medicationName}</h2>
                      <p>
                        {entry.patientName} | {entry.prescriptionId}
                      </p>
                      <p>Last opened {formatDate(entry.lastViewedAt)}</p>
                      {quickReopenById[entry.prescriptionId] ? (
                        <form action={reopenRecentPrescription} className="form">
                          <input type="hidden" name="prescriptionId" value={entry.prescriptionId} />
                          <button type="submit">Reopen now</button>
                        </form>
                      ) : null}
                      <form action={lookupPrescriptionStatus} className="form">
                        <input type="hidden" name="prescriptionId" value={entry.prescriptionId} />
                        <label>
                          Date of birth
                          <input name="dateOfBirth" type="date" />
                        </label>
                        <button type="submit">Reopen prescription</button>
                      </form>
                    </article>
                  ))}
                </div>
              </article>
            ) : null}
          </div>
        )}
      </section>
    </main>
  );
}

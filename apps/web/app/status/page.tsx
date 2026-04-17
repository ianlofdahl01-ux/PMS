import {
  getPatientDelayCopy,
  getPatientInsuranceDelayDetail,
  getPatientInventoryDelayDetail,
  getPatientPrescriberDelayDetail,
  getPatientSchedulingDelayDetail,
  getPatientShipmentDelayDetail,
  patientStatusCopy,
  type PrescriptionStatusView
} from "../../../../packages/shared-contracts/src";
import { submitPatientResponse } from "./actions";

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

function formatDateTime(value: string) {
  return new Date(value).toLocaleString();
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
    const estimatedArrival = statusView.prescription.estimatedDeliveryDate
      ? new Date(statusView.prescription.estimatedDeliveryDate).toLocaleDateString()
      : addDays(latestEntry.occurredAt, 2).toLocaleDateString();
    return {
      title: "Delivery outlook",
      body: `Shipment is in motion. Estimated arrival: ${estimatedArrival}.`,
      detail: `Last movement recorded ${formatDateTime(statusView.prescription.shippedAt ?? latestEntry.occurredAt)}.`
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
    title: "Temporary delay",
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

type StatusPageProps = {
  searchParams?: Promise<{
    patientName?: string;
    prescriptionId?: string;
    medicationName?: string;
    submitted?: string;
    responded?: string;
  }>;
};

async function loadPrescriptionStatus(prescriptionId: string): Promise<PrescriptionStatusView | null> {
  const response = await fetch(
    `${process.env.API_BASE_URL ?? "http://localhost:4000"}/prescriptions/${prescriptionId}/timeline`,
    {
      cache: "no-store"
    }
  );

  if (!response.ok) {
    return null;
  }

  return (await response.json()) as PrescriptionStatusView;
}

export default async function StatusPage({ searchParams }: StatusPageProps) {
  const resolvedSearchParams = await searchParams;
  const prescriptionId = resolvedSearchParams?.prescriptionId;
  const patientName = resolvedSearchParams?.patientName ?? "Patient";
  const medicationName = resolvedSearchParams?.medicationName;
  const submitted = resolvedSearchParams?.submitted === "1";
  const responded = resolvedSearchParams?.responded === "1";
  const statusView = prescriptionId ? await loadPrescriptionStatus(prescriptionId) : null;
  const prescription = statusView?.prescription ?? null;
  const latestEntry = statusView?.history[statusView.history.length - 1];
  const shipmentCopy = statusView ? buildShipmentCopy(statusView) : null;
  const delayCopy = statusView ? buildDelayCopy(statusView) : null;
  const nextStepCopy = statusView ? buildNextStepCopy(statusView) : null;
  const patientOutreachCopy = statusView ? buildPatientOutreachCopy(statusView) : null;
  const trackingUrl = prescription
    ? buildTrackingUrl(prescription.shipmentCarrier, prescription.trackingNumber)
    : null;

  return (
    <main className="shell">
      <section className="panel">
        <p className="eyebrow">Status Tracking</p>
        <h1>{patientName}&apos;s prescription status</h1>
        {submitted ? (
          <p className="successCopy">
            Intake submitted for {medicationName ?? "the requested medication"}. Save prescription ID{" "}
            <strong>{prescriptionId}</strong> if you want to look this record up later.
          </p>
        ) : null}
        {responded ? (
          <p className="successCopy">
            Your response was sent to the pharmacy team. They can now continue reviewing prescription{" "}
            <strong>{prescriptionId}</strong>.
          </p>
        ) : null}
        {prescription ? (
          <div className="timeline">
            <article className="timelineItem">
              <h2>Last update summary</h2>
              <p>{delayCopy?.body ?? shipmentCopy?.body}</p>
              <p>{delayCopy?.detail ?? shipmentCopy?.detail}</p>
              {latestEntry?.note ? <p>Latest workflow note: {latestEntry.note}</p> : null}
            </article>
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
                  }) ?? "The pharmacy team is still working through an inventory issue before this prescription can continue."}
                </p>
                {prescription.inventoryResolvedAt ? <p>Last inventory update: {formatDateTime(prescription.inventoryResolvedAt)}</p> : null}
              </article>
            ) : null}
            {prescription.workflowStateReason === "fulfillment_delay" ||
            prescription.schedulingFulfillmentIssueSubtype ||
            prescription.schedulingFulfillmentResolution ? (
              <article className="timelineItem">
                <h2>Scheduling and fulfillment</h2>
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
                <h2>Shipment issue</h2>
                <p>
                  {getPatientShipmentDelayDetail({
                    reason: prescription.workflowStateReason,
                    shipmentIssueSubtype: prescription.shipmentIssueSubtype,
                    shipmentResolution: prescription.shipmentResolution
                  }) ?? "The pharmacy team is still working through a shipment issue before this delivery can be completed."}
                </p>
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
            {prescription.workflowStateReason === "insurance_issue" ||
            prescription.insuranceIssueSubtype ||
            prescription.insuranceResolution ? (
              <article className="timelineItem">
                <h2>Coverage review</h2>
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
                <h2>Prescriber review</h2>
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
                  Current workflow update: {prescription.workflowState.replaceAll("_", " ")}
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
              <h2>Status history</h2>
              <div className="timeline">
                {statusView?.history.map((entry, index) => (
                  <article className="timelineItem" key={`${entry.status}-${entry.occurredAt}-${index}`}>
                    <h2>{entry.status}</h2>
                    <p>{formatDateTime(entry.occurredAt)}</p>
                    <p>{patientStatusCopy[entry.status]}</p>
                    {entry.note ? <p>workflow note: {entry.note}</p> : null}
                  </article>
                ))}
              </div>
            </article>
            <article className="timelineItem">
              <h2>{nextStepCopy?.title ?? "What happens next"}</h2>
              <p>{nextStepCopy?.body}</p>
            </article>
            {prescription.workflowStateReason === "patient_response" ? (
              <article className="timelineItem">
                <h2>Respond to the pharmacy team</h2>
                <p>
                  If you already have the requested information, send it here so the team can move the
                  prescription forward.
                </p>
                <form action={submitPatientResponse} className="form">
                  <input type="hidden" name="prescriptionId" value={prescription.id} />
                  <input type="hidden" name="patientName" value={patientName} />
                  <label>
                    Your response
                    <textarea
                      name="message"
                      rows={4}
                      placeholder="Example: My address is confirmed and I can receive the shipment after 3 PM."
                    />
                  </label>
                  <button type="submit">Send response</button>
                </form>
              </article>
            ) : null}
            <article className="timelineItem">
              <h2>Pharmacist notes</h2>
              <p>{prescription.notes}</p>
            </article>
          </div>
        ) : (
          <div className="timeline">
            <article className="timelineItem">
              <h2>Look up a prescription</h2>
              <p>Enter a prescription ID from intake or the pharmacist workflow to load the live status.</p>
              <form action="/status" className="form">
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
                  Patient name
                  <input
                    name="patientName"
                    type="text"
                    defaultValue={resolvedSearchParams?.patientName ?? ""}
                    placeholder="Jane Doe"
                  />
                </label>
                <button type="submit">Load status</button>
              </form>
              {prescriptionId ? (
                <p className="errorCopy">
                  No prescription was found for <strong>{prescriptionId}</strong>.
                </p>
              ) : null}
            </article>
          </div>
        )}
      </section>
    </main>
  );
}

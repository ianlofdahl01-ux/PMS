function getLatestTimelineEntry(timeline, predicate) {
  return [...timeline]
    .sort((left, right) => Date.parse(right.occurredAt) - Date.parse(left.occurredAt))
    .find(predicate);
}

function getResponseAcknowledgementCopy(responseKind) {
  switch (responseKind) {
    case "shipment_confirmation":
      return {
        title: "Delivery confirmation received",
        summary: "Your delivery confirmation was received and sent back to the pharmacy team."
      };
    case "payment_follow_up":
      return {
        title: "Payment update received",
        summary: "Your payment update was received and sent to the pharmacy team."
      };
    case "patient_response":
    default:
      return {
        title: "Response received",
        summary: "Your response was received and sent to the pharmacy team."
      };
  }
}

function getLatestPatientResponseAcknowledgement(statusView) {
  const { prescription, timeline } = statusView;

  if (prescription.workflowStateReason === "patient_response") {
    return null;
  }

  const latestPatientResponse = getLatestTimelineEntry(
    timeline,
    (entry) => entry.kind === "patient_response"
  );

  if (!latestPatientResponse) {
    return null;
  }

  const hasLaterTimelineUpdate = timeline.some(
    (entry) => Date.parse(entry.occurredAt) > Date.parse(latestPatientResponse.occurredAt)
  );

  if (hasLaterTimelineUpdate) {
    return null;
  }

  const latestWaitingContext = getLatestTimelineEntry(timeline, (entry) => {
    if (Date.parse(entry.occurredAt) > Date.parse(latestPatientResponse.occurredAt)) {
      return false;
    }

    return (
      (entry.kind === "workflow" &&
        (entry.reason === "patient_response" || entry.reason === "payment_outreach")) ||
      (entry.kind === "shipment_resolution" && entry.resolution === "patient_action_required")
    );
  });

  const timelineChapter =
    latestWaitingContext?.kind === "shipment_resolution" ? "shipment_recovery" : "progress";
  const acknowledgementCopy =
    latestWaitingContext?.kind === "shipment_resolution"
      ? getResponseAcknowledgementCopy("shipment_confirmation")
      : latestWaitingContext?.kind === "workflow" && latestWaitingContext.reason === "payment_outreach"
        ? getResponseAcknowledgementCopy("payment_follow_up")
        : getResponseAcknowledgementCopy(latestPatientResponse.responseKind);

  return {
    kind: "response_received",
    title: acknowledgementCopy.title,
    eyebrow: "Under pharmacist review",
    summary: acknowledgementCopy.summary,
    detail: `Submitted ${new Date(latestPatientResponse.occurredAt).toLocaleString()}. The pharmacy team is reviewing your update and will post the next step here.`,
    timelineChapter,
    responseReceived: latestPatientResponse.message
  };
}

export function getPatientActionAsk(prescription, fallback) {
  return prescription.patientFacingAsk || fallback;
}

function buildPatientResponseAction(statusView) {
  const { prescription, timeline } = statusView;

  if (prescription.workflowStateReason !== "patient_response") {
    return null;
  }

  const latestWorkflowEntry = getLatestTimelineEntry(
    timeline,
    (entry) => entry.kind === "workflow" && entry.reason === "patient_response"
  );
  const detail = getPatientActionAsk(
    prescription,
    prescription.workflowStateNote ||
    latestWorkflowEntry?.note ||
    "Reply with the requested information so the pharmacy team can continue your prescription."
  );

  return {
    kind: "patient_response",
    title: "Respond to the pharmacy team",
    eyebrow: "Patient response needed",
    summary: "Your prescription is waiting on information that only you can confirm.",
    detail,
    responseLabel: "Your response",
    responsePlaceholder:
      "Example: My delivery address is confirmed and I can receive the shipment after 3 PM.",
    submitLabel: "Send response",
    timelineChapter: "progress"
  };
}

function buildShipmentAction(statusView) {
  const { prescription, timeline } = statusView;

  if (
    prescription.workflowStateReason !== "shipment_exception" ||
    prescription.shipmentResolution !== "patient_action_required"
  ) {
    return null;
  }

  const latestResolutionEntry = getLatestTimelineEntry(
    timeline,
    (entry) => entry.kind === "shipment_resolution" && entry.resolution === "patient_action_required"
  );
  const latestWorkflowEntry = getLatestTimelineEntry(
    timeline,
    (entry) => entry.kind === "workflow" && entry.reason === "shipment_exception"
  );
  const detail = getPatientActionAsk(
    prescription,
    prescription.shipmentResolutionNote ||
    latestResolutionEntry?.note ||
    prescription.workflowStateNote ||
    latestWorkflowEntry?.note ||
    "Confirm the best delivery instructions or any special access details so the carrier can complete the shipment."
  );

  return {
    kind: "shipment_confirmation",
    title: "Confirm delivery instructions",
    eyebrow: "Delivery action needed",
    summary: "The pharmacy team needs one more delivery confirmation from you before this shipment can keep moving.",
    detail,
    responseLabel: "Delivery confirmation",
    responsePlaceholder:
      "Example: Please leave the package with the front desk and call me when the driver arrives.",
    submitLabel: "Send delivery confirmation",
    timelineChapter: "shipment_recovery"
  };
}

function buildPaymentAction(statusView) {
  const { prescription, timeline } = statusView;

  if (prescription.workflowStateReason !== "payment_outreach") {
    return null;
  }

  const latestWorkflowEntry = getLatestTimelineEntry(
    timeline,
    (entry) => entry.kind === "workflow" && entry.reason === "payment_outreach"
  );
  const detail = getPatientActionAsk(
    prescription,
    prescription.workflowStateNote ||
    latestWorkflowEntry?.note ||
    "Share any updated payment, card, or billing details so the pharmacy team can complete the payment review."
  );

  return {
    kind: "payment_follow_up",
    title: "Share updated payment details",
    eyebrow: "Payment follow-up needed",
    summary: "Your prescription cannot continue until the pharmacy team hears back about payment details.",
    detail,
    responseLabel: "Payment update",
    responsePlaceholder:
      "Example: I have a new card on file and can be reached at 555-0100 this afternoon for payment follow-up.",
    submitLabel: "Send payment update",
    timelineChapter: "progress"
  };
}

export function buildCurrentPatientAction(statusView) {
  return (
    buildPatientResponseAction(statusView) ||
    buildShipmentAction(statusView) ||
    buildPaymentAction(statusView) ||
    getLatestPatientResponseAcknowledgement(statusView) ||
    null
  );
}

export function buildStatusSuccessHref(prescriptionId, action, extraParams = {}) {
  const params = new URLSearchParams({
    updated: "1",
    action
  });

  if (prescriptionId?.trim()) {
    params.set("prescriptionId", prescriptionId.trim());
  }

  for (const [key, value] of Object.entries(extraParams)) {
    if (typeof value === "string" && value.trim()) {
      params.set(key, value.trim());
    }
  }

  return `/status?${params.toString()}`;
}

export function buildStatusErrorHref(action, detail, extraParams = {}) {
  const params = new URLSearchParams({
    errorAction: action
  });

  if (detail?.trim()) {
    params.set("error", detail.trim());
  }

  for (const [key, value] of Object.entries(extraParams)) {
    if (typeof value === "string" && value.trim()) {
      params.set(key, value.trim());
    }
  }

  return `/status?${params.toString()}`;
}

function formatResponseKindLabel(responseKind) {
  switch (responseKind) {
    case "shipment_confirmation":
      return "delivery confirmation";
    case "payment_follow_up":
      return "payment update";
    case "patient_response":
    default:
      return "response";
  }
}

export function formatStatusSuccessMessage(action, prescriptionId, responseKind) {
  switch (action) {
    case "lookup_verified":
      return prescriptionId
        ? `Prescription ${prescriptionId} was verified and loaded.`
        : "Prescription status was verified and loaded.";
    case "reopened_recent":
      return prescriptionId
        ? `Prescription ${prescriptionId} was reopened from your recent history.`
        : "Your recent prescription was reopened.";
    case "responded":
      return prescriptionId
        ? `Your ${formatResponseKindLabel(responseKind)} was sent to the pharmacy team for prescription ${prescriptionId}.`
        : `Your ${formatResponseKindLabel(responseKind)} was sent to the pharmacy team.`;
    case "refill_requested":
      return prescriptionId
        ? `A refill request was sent for prescription ${prescriptionId}.`
        : "Your refill request was sent.";
    case "preferences_updated":
      return prescriptionId
        ? `Notification preferences were updated for prescription ${prescriptionId}.`
        : "Notification preferences were updated.";
    default:
      return prescriptionId
        ? `Prescription ${prescriptionId} was updated successfully.`
        : "Your prescription update was saved.";
  }
}

export function formatStatusErrorMessage(action, prescriptionId, detail, responseKind) {
  switch (action) {
    case "lookup_verified":
      return detail ?? "We could not verify that prescription. Re-enter the prescription ID and date of birth.";
    case "reopened_recent":
      return detail ?? "That recent prescription could not be reopened. Verify it again with your date of birth.";
    case "responded":
      return detail ?? `Your ${formatResponseKindLabel(responseKind)} could not be sent right now.`;
    case "refill_requested":
      return detail ?? "Your refill request could not be sent right now.";
    case "preferences_updated":
      return detail ?? "Notification preferences could not be updated right now.";
    default:
      return detail ?? (prescriptionId
        ? `Something went wrong while updating prescription ${prescriptionId}.`
        : "Something went wrong while loading this prescription.");
  }
}

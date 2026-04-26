export function buildPharmacistSuccessHref(
  prescriptionId,
  action,
  extraParams
) {
  const params = new URLSearchParams({
    updated: "1",
    prescriptionId,
    action
  });

  for (const [key, value] of Object.entries(extraParams ?? {})) {
    if (value?.trim()) {
      params.set(key, value);
    }
  }

  return `/pharmacist?${params.toString()}`;
}

export function buildPharmacistErrorHref(
  action,
  message,
  extraParams
) {
  const params = new URLSearchParams({
    error: message,
    errorAction: action
  });

  for (const [key, value] of Object.entries(extraParams ?? {})) {
    if (value?.trim()) {
      params.set(key, value);
    }
  }

  return `/pharmacist?${params.toString()}`;
}

export function formatPharmacistSuccessMessage(
  action,
  prescriptionId,
  statusLabel
) {
  const target = `Prescription ${prescriptionId ?? "record"}`;

  switch (action) {
    case "status_updated":
      return `${target} status was updated to ${statusLabel?.replaceAll("_", " ") ?? "the selected status"}.`;
    case "workflow_updated":
      return `${target} workflow state was updated.`;
    case "assigned_to_me":
      return `${target} was assigned to you.`;
    case "unassigned":
      return `${target} was released back to the team queue.`;
    case "claimed_next":
      return `${target} was claimed from the unassigned queue.`;
    case "handoff_acknowledged":
      return `${target} handoff was acknowledged.`;
    case "outreach_logged":
      return `${target} outreach attempt was logged.`;
    case "payer_outreach_logged":
      return `${target} payer outreach attempt was logged.`;
    case "insurance_resolved":
      return `${target} insurance workflow was resolved.`;
    case "prescriber_outreach_logged":
      return `${target} prescriber outreach attempt was logged.`;
    case "prescriber_resolved":
      return `${target} prescriber workflow was resolved.`;
    case "provider_reply_reviewed":
      return `${target} provider reply was reviewed and the pharmacist queue was updated.`;
    case "supplier_outreach_logged":
      return `${target} supplier outreach attempt was logged.`;
    case "inventory_resolved":
      return `${target} inventory workflow was resolved.`;
    case "scheduling_outreach_logged":
      return `${target} scheduling outreach attempt was logged.`;
    case "scheduling_resolved":
      return `${target} scheduling workflow was resolved.`;
    case "carrier_outreach_logged":
      return `${target} carrier outreach attempt was logged.`;
    case "shipment_resolved":
      return `${target} shipment workflow was resolved.`;
    case "outreach_resolved":
      return `${target} outreach workflow was resolved.`;
    default:
      return `${target} was updated successfully.`;
  }
}

function appendPharmacistErrorDetail(baseMessage, detail) {
  const normalizedDetail = detail?.trim();

  if (!normalizedDetail) {
    return baseMessage;
  }

  const normalizedBase = baseMessage.replace(/[.!?]+$/g, "").toLowerCase();
  const comparableDetail = normalizedDetail.replace(/[.!?]+$/g, "").toLowerCase();

  if (normalizedBase === comparableDetail) {
    return normalizedDetail;
  }

  return `${baseMessage} ${normalizedDetail}`;
}

export function formatPharmacistErrorMessage(
  action,
  prescriptionId,
  errorDetail
) {
  const target = `Prescription ${prescriptionId ?? "record"}`;

  switch (action) {
    case "assigned_to_me":
      return appendPharmacistErrorDetail(`${target} could not be assigned to you.`, errorDetail);
    case "unassigned":
      return appendPharmacistErrorDetail(`${target} could not be released back to the team queue.`, errorDetail);
    case "claimed_next":
      return appendPharmacistErrorDetail("The next unassigned prescription could not be claimed.", errorDetail);
    case "handoff_acknowledged":
      return appendPharmacistErrorDetail(`${target} handoff could not be acknowledged.`, errorDetail);
    case "open_operational_alert":
      return appendPharmacistErrorDetail("The operational alert could not be opened.", errorDetail);
    case "dismiss_operational_alert":
      return appendPharmacistErrorDetail("The operational alert could not be dismissed.", errorDetail);
    case "outreach_logged":
      return appendPharmacistErrorDetail(`${target} patient outreach could not be logged.`, errorDetail);
    case "payer_outreach_logged":
      return appendPharmacistErrorDetail(`${target} payer outreach could not be logged.`, errorDetail);
    case "insurance_resolved":
      return appendPharmacistErrorDetail(`${target} insurance workflow could not be resolved.`, errorDetail);
    case "prescriber_outreach_logged":
      return appendPharmacistErrorDetail(`${target} prescriber outreach could not be logged.`, errorDetail);
    case "prescriber_resolved":
      return appendPharmacistErrorDetail(`${target} prescriber workflow could not be resolved.`, errorDetail);
    case "provider_reply_reviewed":
      return appendPharmacistErrorDetail(`${target} provider reply could not be marked as reviewed.`, errorDetail);
    case "supplier_outreach_logged":
      return appendPharmacistErrorDetail(`${target} supplier outreach could not be logged.`, errorDetail);
    case "inventory_resolved":
      return appendPharmacistErrorDetail(`${target} inventory workflow could not be resolved.`, errorDetail);
    case "scheduling_outreach_logged":
      return appendPharmacistErrorDetail(`${target} scheduling outreach could not be logged.`, errorDetail);
    case "scheduling_resolved":
      return appendPharmacistErrorDetail(`${target} scheduling workflow could not be resolved.`, errorDetail);
    case "carrier_outreach_logged":
      return appendPharmacistErrorDetail(`${target} carrier outreach could not be logged.`, errorDetail);
    case "shipment_resolved":
      return appendPharmacistErrorDetail(`${target} shipment workflow could not be resolved.`, errorDetail);
    case "outreach_resolved":
      return appendPharmacistErrorDetail(`${target} outreach workflow could not be resolved.`, errorDetail);
    default:
      return errorDetail?.trim() || "Something went wrong while updating the pharmacist queue.";
  }
}

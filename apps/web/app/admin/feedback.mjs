export function buildAdminSuccessHref(
  action,
  extraParams
) {
  const params = new URLSearchParams({
    updated: "1",
    action
  });

  for (const [key, value] of Object.entries(extraParams ?? {})) {
    if (value?.trim()) {
      params.set(key, value);
    }
  }

  return `/admin?${params.toString()}`;
}

export function buildAdminSettingsHref(
  settings,
  extraParams
) {
  const params = new URLSearchParams({
    settings
  });

  for (const [key, value] of Object.entries(extraParams ?? {})) {
    if (value?.trim()) {
      params.set(key, value);
    }
  }

  return `/admin?${params.toString()}`;
}

export function buildAdminErrorHref(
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

  return `/admin?${params.toString()}`;
}

export function formatAdminSettingsMessage(
  settings,
  family
) {
  if (settings === "thresholds_saved") {
    return "Operational alert thresholds were saved.";
  }

  if (settings === "workflow_policy_saved") {
    return "Workflow policy settings were saved.";
  }

  if (settings === "workflow_family_reset") {
    return `The ${family?.replaceAll("_", " ") ?? "selected"} family policy was reset to default.`;
  }

  if (settings === "workflow_all_families_reset") {
    return "All family-specific workflow policies were reset to default.";
  }

  return null;
}

export function formatAdminSuccessMessage(
  action,
  username,
  family,
  prescriptionId
) {
  switch (action) {
    case "invite_user":
      return `Invite created for ${username ?? "that user"}. Refreshes should now show its notification progress here.`;
    case "password_reset_generated":
      return `Password reset created for ${username ?? "that user"}. The newest inbox message should contain the reset link.`;
    case "insurance_resolved":
      return `Insurance workflow updated for ${prescriptionId ?? "that prescription"}. The latest coverage outcome is shown below.`;
    case "shipment_resolved":
      return `Shipment workflow updated for ${prescriptionId ?? "that prescription"}. The latest delivery outcome is shown below.`;
    case "provider_reply_reviewed":
      return `Provider reply reviewed for ${prescriptionId ?? "that prescription"}. The queue should now reflect the latest follow-up state.`;
    case "thresholds_updated":
      return "Operational alert thresholds were saved.";
    case "workflow_policy_updated":
      return "Workflow policy settings were saved.";
    case "workflow_family_reset":
      return `The ${family?.replaceAll("_", " ") ?? "selected"} family policy was reset to default.`;
    case "workflow_all_families_reset":
      return "All family-specific workflow policies were reset to default.";
    default:
      return null;
  }
}

function appendAdminErrorDetail(baseMessage, detail) {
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

export function formatAdminErrorMessage(
  action,
  detail
) {
  switch (action) {
    case "invite_user":
      return appendAdminErrorDetail("The user invitation could not be created.", detail);
    case "user_status_updated":
      return appendAdminErrorDetail("The user status could not be updated.", detail);
    case "user_access_updated":
      return appendAdminErrorDetail("The user access settings could not be updated.", detail);
    case "notification_retry":
      return appendAdminErrorDetail("Notification delivery could not be retried.", detail);
    case "escalation_sweep":
      return appendAdminErrorDetail("The escalation sweep could not be run.", detail);
    case "invitation_regenerated":
      return appendAdminErrorDetail("The invitation could not be regenerated.", detail);
    case "password_reset_generated":
      return appendAdminErrorDetail("The password reset could not be generated.", detail);
    case "invitation_revoked":
      return appendAdminErrorDetail("The invitation could not be revoked.", detail);
    case "password_reset_revoked":
      return appendAdminErrorDetail("The password reset could not be revoked.", detail);
    case "prescription_reassigned":
      return appendAdminErrorDetail("The prescription owner could not be updated.", detail);
    case "workflow_updated":
      return appendAdminErrorDetail("The prescription workflow state could not be updated.", detail);
    case "outreach_logged":
      return appendAdminErrorDetail("The patient outreach attempt could not be logged.", detail);
    case "outreach_resolved":
      return appendAdminErrorDetail("The patient outreach workflow could not be resolved.", detail);
    case "payer_outreach_logged":
      return appendAdminErrorDetail("The payer outreach attempt could not be logged.", detail);
    case "insurance_resolved":
      return appendAdminErrorDetail("The insurance workflow could not be resolved.", detail);
    case "prescriber_outreach_logged":
      return appendAdminErrorDetail("The prescriber outreach attempt could not be logged.", detail);
    case "prescriber_resolved":
      return appendAdminErrorDetail("The prescriber workflow could not be resolved.", detail);
    case "supplier_outreach_logged":
      return appendAdminErrorDetail("The supplier outreach attempt could not be logged.", detail);
    case "inventory_resolved":
      return appendAdminErrorDetail("The inventory workflow could not be resolved.", detail);
    case "scheduling_outreach_logged":
      return appendAdminErrorDetail("The scheduling outreach attempt could not be logged.", detail);
    case "scheduling_resolved":
      return appendAdminErrorDetail("The scheduling workflow could not be resolved.", detail);
    case "carrier_outreach_logged":
      return appendAdminErrorDetail("The carrier outreach attempt could not be logged.", detail);
    case "shipment_resolved":
      return appendAdminErrorDetail("The shipment workflow could not be resolved.", detail);
    case "provider_reply_reviewed":
      return appendAdminErrorDetail("The provider reply could not be marked as reviewed.", detail);
    case "thresholds_updated":
      return appendAdminErrorDetail("Operational alert thresholds could not be saved.", detail);
    case "workflow_policy_updated":
      return appendAdminErrorDetail("Workflow policy settings could not be saved.", detail);
    case "workflow_family_reset":
      return appendAdminErrorDetail("The selected family workflow policy could not be reset.", detail);
    case "workflow_all_families_reset":
      return appendAdminErrorDetail("All family workflow policies could not be reset.", detail);
    default:
      return detail?.trim() || "Something went wrong while updating the admin console.";
  }
}

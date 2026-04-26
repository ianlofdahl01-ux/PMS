import {
  getPatientDelayCopy,
  getPatientInsuranceDelayDetail,
  getPatientInventoryDelayDetail,
  getPatientPrescriberDelayDetail,
  getPatientSchedulingDelayDetail,
  getPatientShipmentDelayDetail,
  getPatientWorkflowUpdateTitle
} from "../../../../packages/shared-contracts/src/patient-status.ts";

export function buildDelayCopy(statusView, formatDateTime) {
  if (statusView.prescription.outreachResolution === "unable_to_reach") {
    return {
      title: "Contact needed",
      body: "The pharmacy team still needs information from you before this prescription can continue.",
      detail:
        statusView.prescription.outreachResolutionNote?.trim() ||
        "Please contact the pharmacy team directly so they can reopen the request."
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
      statusView.prescription.workflowStateNote?.trim() ??
      (statusView.prescription.workflowStateUpdatedAt
        ? `Last updated ${formatDateTime(statusView.prescription.workflowStateUpdatedAt)}.`
        : "The pharmacy team will post another update here as soon as work can continue.")
  };
}

import { getPatientDelayCopy } from "../../../../packages/shared-contracts/src/patient-status.ts";

export function buildNextStepCopy(statusView) {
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

    if (
      prescription.workflowStateReason === "patient_response" ||
      prescription.workflowStateReason === "payment_outreach"
    ) {
      return {
        title: "What you can do",
        body:
          prescription.workflowStateReason === "payment_outreach"
            ? "Reply below or follow up with the pharmacy team directly with your updated payment details. Once they hear from you, the prescription can move forward again."
            : "Reply below or follow up with the pharmacy team directly. Once your response is received, the prescription can move forward again."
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
          : prescription.workflowStateReason === "clinical_review"
            ? "A pharmacist is reviewing the prescription details and will post the next review update here as soon as work can continue."
          : "The pharmacy team is tracking this delay and will update this page as soon as the prescription can move forward."
    };
  }

  if (prescription.workflowStateReason === "clinical_review") {
    return {
      title: "What happens next",
      body: "A pharmacist is reviewing the prescription details and will post the next review update here as soon as work can continue."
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

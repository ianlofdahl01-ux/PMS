import type { DomainEvent, PrescriptionStatus, PrescriptionWorkflowState } from "./events";
import type {
  CarrierOutreachChannel,
  InsuranceIssueSubtype,
  InsuranceResolution,
  InventoryIssueSubtype,
  InventoryResolution,
  PrescriberIssueSubtype,
  PrescriberResolution,
  PrescriptionWorkflowReason,
  ShipmentProgress,
  ShipmentIssueSubtype,
  ShipmentResolution,
  SchedulingFulfillmentIssueSubtype,
  SchedulingFulfillmentResolution
} from "./prescription";

export const patientStatusCopy: Record<PrescriptionStatus, string> = {
  received: "We received your prescription request.",
  under_review: "Your prescription request is now under pharmacist review.",
  payment_pending: "Your prescription is waiting on payment or coverage confirmation.",
  ready_for_fulfillment: "Your prescription is approved and being prepared for fulfillment.",
  shipped: "Your prescription has shipped."
};

export const patientStatusLabel: Record<PrescriptionStatus, string> = {
  received: "Received",
  under_review: "Pharmacist review",
  payment_pending: "Payment check",
  ready_for_fulfillment: "Ready to fill",
  shipped: "Shipped"
};

export function getPatientStatusLabel(status: PrescriptionStatus) {
  return patientStatusLabel[status];
}

const patientShipmentProgressCopy: Record<ShipmentProgress, string> = {
  label_created: "A shipping label was created for your prescription.",
  in_transit: "Your prescription is in transit.",
  out_for_delivery: "Your prescription is out for delivery.",
  delivered: "Your prescription was delivered."
};

const patientWorkflowReasonCopy: Partial<Record<PrescriptionWorkflowReason, string>> = {
  insurance_issue: "There is a coverage or insurance question to resolve before this prescription can keep moving.",
  inventory_shortage: "A supply issue is still holding this prescription before it can keep moving.",
  fulfillment_delay: "Delivery or pickup details still need to be confirmed before this prescription can continue.",
  shipment_exception: "There is a delivery problem with this shipment, and the pharmacy team is working on it.",
  patient_response: "The pharmacy team still needs one more response from you before this prescription can continue.",
  payment_outreach: "Payment details still need to be confirmed before this prescription can continue.",
  provider_question: "The pharmacy team is waiting on information from your prescriber before this prescription can continue.",
  clinical_review: "A pharmacist is reviewing the prescription details before this prescription can continue.",
  other: "The pharmacy team is tracking an active prescription update before this prescription can continue."
};

export function buildPatientResponseReminderMessage(prescriptionId: string) {
  return `Reminder: we still need your response before the pharmacy team can continue. Reference ID: ${prescriptionId}.`;
}

export function getPatientShipmentProgressCopy(progress?: ShipmentProgress) {
  return progress ? patientShipmentProgressCopy[progress] : null;
}

export function formatPatientFacingText(value: string) {
  return value
    .split("_")
    .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1))
    .join(" ");
}

export function getPatientShipmentProgressLabel(progress: ShipmentProgress) {
  return formatPatientFacingText(progress);
}

export function getPatientShipmentIssueSubtypeLabel(subtype: ShipmentIssueSubtype) {
  return formatPatientFacingText(subtype);
}

export function getPatientShipmentResolutionLabel(resolution: ShipmentResolution) {
  return formatPatientFacingText(resolution);
}

export function getPatientCarrierOutreachChannelLabel(channel: CarrierOutreachChannel) {
  return formatPatientFacingText(channel);
}

export function getPatientWorkflowReasonLabel(reason: PrescriptionWorkflowReason) {
  return formatPatientFacingText(reason);
}

export function getPatientWorkflowUpdateTitle(reason?: PrescriptionWorkflowReason) {
  switch (reason) {
    case "insurance_issue":
      return "Coverage update";
    case "provider_question":
      return "Prescriber update";
    case "inventory_shortage":
      return "Supply update";
    case "fulfillment_delay":
      return "Delivery planning update";
    case "shipment_exception":
      return "Delivery issue update";
    case "patient_response":
      return "Patient response needed";
    case "payment_outreach":
      return "Payment update";
    case "clinical_review":
      return "Pharmacist review update";
    case "other":
      return "Prescription update";
    default:
      return "Prescription update";
  }
}

export function getPatientWorkflowStateCopy(input: {
  workflowState: PrescriptionWorkflowState;
  reason?: PrescriptionWorkflowReason;
}) {
  if (input.workflowState === "blocked") {
    return input.reason
      ? "Work on this prescription is temporarily paused until this issue is resolved."
      : "Work on this prescription is temporarily paused.";
  }

  if (input.workflowState === "paused") {
    return input.reason
      ? "This prescription is waiting on one more step before it can keep moving."
      : "This prescription is waiting on the next step.";
  }

  if (input.workflowState === "in_progress") {
    return "The pharmacy team is actively working on this prescription.";
  }

  return "The pharmacy team is tracking the next step for this prescription.";
}

export function buildPatientWorkflowMessage(input: {
  workflowState: PrescriptionWorkflowState;
  reason?: PrescriptionWorkflowReason;
  prescriptionId: string;
}) {
  if (input.workflowState !== "paused" && input.workflowState !== "blocked") {
    return null;
  }

  const reasonCopy = input.reason ? patientWorkflowReasonCopy[input.reason] : undefined;

  if (!reasonCopy) {
    return null;
  }

  return `${reasonCopy} Reference ID: ${input.prescriptionId}.`;
}

export function getPatientDelayCopy(input: {
  workflowState: PrescriptionWorkflowState;
  reason?: PrescriptionWorkflowReason;
}) {
  if (input.workflowState !== "paused" && input.workflowState !== "blocked") {
    return null;
  }

  return input.reason ? patientWorkflowReasonCopy[input.reason] ?? null : null;
}

const patientInsuranceSubtypeCopy: Partial<Record<InsuranceIssueSubtype, string>> = {
  prior_authorization: "Your plan is reviewing a prior authorization before this prescription can continue.",
  coverage_denied: "The pharmacy team is reviewing a coverage denial with your plan.",
  formulary_exception: "The pharmacy team is asking your plan to approve a formulary exception.",
  step_therapy: "Your plan requires a step therapy review before this prescription can continue.",
  plan_limit: "Your plan has a limit that the pharmacy team is reviewing.",
  coordination_of_benefits: "The pharmacy team is confirming how your benefits should be coordinated.",
  member_info_mismatch: "The pharmacy team is checking a mismatch in the insurance information on file.",
  other: "The pharmacy team is reviewing a coverage issue with your plan."
};

const patientInsuranceResolutionCopy: Partial<Record<InsuranceResolution, string>> = {
  approved_by_payer: "Your plan approved this coverage review and the pharmacy team can keep moving your prescription.",
  authorization_approved: "Your prior authorization was approved and the pharmacy team can keep moving your prescription.",
  alternate_benefit_found: "The pharmacy team found another coverage path and can continue your prescription.",
  coverage_denied: "Coverage was denied and the pharmacy team is reviewing the next step.",
  patient_action_required: "The pharmacy team may need updated insurance information from you before this prescription can continue."
};

export function getPatientInsuranceDelayDetail(input: {
  reason?: PrescriptionWorkflowReason;
  insuranceIssueSubtype?: InsuranceIssueSubtype;
  insuranceResolution?: InsuranceResolution;
}) {
  if (input.reason !== "insurance_issue") {
    return null;
  }

  if (input.insuranceResolution) {
    return patientInsuranceResolutionCopy[input.insuranceResolution] ?? null;
  }

  if (input.insuranceIssueSubtype) {
    return patientInsuranceSubtypeCopy[input.insuranceIssueSubtype] ?? null;
  }

  return null;
}

const patientPrescriberSubtypeCopy: Partial<Record<PrescriberIssueSubtype, string>> = {
  clarification_needed: "The pharmacy team is waiting on clarification from your prescriber.",
  therapy_change_request: "The pharmacy team is reviewing a treatment change with your prescriber.",
  missing_signature: "The pharmacy team is waiting on an updated prescription from your prescriber.",
  dosage_verification: "The pharmacy team is confirming the prescribed dose with your prescriber.",
  refill_approval: "The pharmacy team is waiting on refill approval from your prescriber.",
  substitution_approval: "The pharmacy team is asking your prescriber to approve a medication substitution.",
  patient_safety_question: "The pharmacy team is reviewing a safety question with your prescriber.",
  other: "The pharmacy team is waiting on information from your prescriber."
};

const patientPrescriberResolutionCopy: Partial<Record<PrescriberResolution, string>> = {
  clarification_received: "Your prescriber sent the needed clarification and the pharmacy team can continue.",
  change_approved: "Your prescriber approved the requested change and the pharmacy team can continue.",
  refill_approved: "Your prescriber approved the refill and the pharmacy team can continue.",
  prescriber_denied: "The pharmacy team is reviewing the prescriber response before the prescription can continue.",
  patient_action_required: "The pharmacy team may need you to contact your prescriber before the prescription can continue."
};

export function getPatientPrescriberDelayDetail(input: {
  reason?: PrescriptionWorkflowReason;
  prescriberIssueSubtype?: PrescriberIssueSubtype;
  prescriberResolution?: PrescriberResolution;
}) {
  if (input.reason !== "provider_question") {
    return null;
  }

  if (input.prescriberResolution) {
    return patientPrescriberResolutionCopy[input.prescriberResolution] ?? null;
  }

  if (input.prescriberIssueSubtype) {
    return patientPrescriberSubtypeCopy[input.prescriberIssueSubtype] ?? null;
  }

  return null;
}

const patientInventorySubtypeCopy: Partial<Record<InventoryIssueSubtype, string>> = {
  manufacturer_backorder: "The medication is on manufacturer backorder and the pharmacy team is reviewing next steps.",
  local_out_of_stock: "This medication is temporarily out of stock and the pharmacy team is watching for supply.",
  cold_chain_delay: "A specialty handling delay is affecting supply for this prescription.",
  partial_fill_only: "Only part of this prescription may be available right now, and the pharmacy team is reviewing options.",
  ndc_substitution_review: "The pharmacy team is reviewing an alternate stocked version of this medication.",
  supplier_delay: "The pharmacy team is waiting on an updated supplier delivery timeline.",
  damaged_inventory: "Replacement inventory is needed before this prescription can continue.",
  other: "The pharmacy team is working through a supply issue before this prescription can continue."
};

const patientInventoryResolutionCopy: Partial<Record<InventoryResolution, string>> = {
  stock_confirmed: "Inventory is available and the pharmacy team can continue your prescription.",
  restock_eta_confirmed: "The pharmacy team confirmed the restock timing and will keep this request moving as soon as supply arrives.",
  partial_fill_available: "The pharmacy team identified a partial fill option and is reviewing the next step.",
  substitution_available: "The pharmacy team identified an alternate stock option and is reviewing the next step.",
  inventory_unavailable: "The pharmacy team is reviewing an inventory shortage before this prescription can continue.",
  patient_action_required: "The pharmacy team may need to review alternate options with you before this prescription can continue."
};

export function getPatientInventoryDelayDetail(input: {
  reason?: PrescriptionWorkflowReason;
  inventoryIssueSubtype?: InventoryIssueSubtype;
  inventoryResolution?: InventoryResolution;
}) {
  if (input.reason !== "inventory_shortage") {
    return null;
  }

  if (input.inventoryResolution) {
    return patientInventoryResolutionCopy[input.inventoryResolution] ?? null;
  }

  if (input.inventoryIssueSubtype) {
    return patientInventorySubtypeCopy[input.inventoryIssueSubtype] ?? null;
  }

  return null;
}

const patientSchedulingSubtypeCopy: Partial<Record<SchedulingFulfillmentIssueSubtype, string>> = {
  delivery_window_coordination: "The pharmacy team is coordinating a delivery window for this prescription.",
  pickup_appointment_needed: "A pickup appointment still needs to be arranged for this prescription.",
  address_confirmation: "The pharmacy team is confirming the delivery details on file.",
  signature_requirement: "A required signature step still needs to be arranged for this delivery.",
  courier_capacity_delay: "Courier capacity is delaying the delivery schedule for this prescription.",
  weather_disruption: "Weather is affecting delivery timing for this prescription.",
  missed_handoff: "A missed pickup or delivery handoff is being rescheduled.",
  other: "The pharmacy team is coordinating delivery or pickup details for this prescription."
};

const patientSchedulingResolutionCopy: Partial<Record<SchedulingFulfillmentResolution, string>> = {
  delivery_scheduled: "Your delivery timing is confirmed and the pharmacy team can continue your prescription.",
  pickup_scheduled: "Your pickup timing is confirmed and the pharmacy team can continue your prescription.",
  address_confirmed: "Your delivery details are confirmed and the pharmacy team can continue your prescription.",
  rescheduled_after_miss: "The pharmacy team rescheduled the fulfillment handoff and can continue the prescription.",
  unable_to_schedule: "The pharmacy team is still reviewing a fulfillment scheduling issue before the prescription can continue.",
  patient_action_required: "The pharmacy team may need one more scheduling confirmation from you before the prescription can continue."
};

export function getPatientSchedulingDelayDetail(input: {
  reason?: PrescriptionWorkflowReason;
  schedulingFulfillmentIssueSubtype?: SchedulingFulfillmentIssueSubtype;
  schedulingFulfillmentResolution?: SchedulingFulfillmentResolution;
}) {
  if (input.reason !== "fulfillment_delay") {
    return null;
  }

  if (input.schedulingFulfillmentResolution) {
    return patientSchedulingResolutionCopy[input.schedulingFulfillmentResolution] ?? null;
  }

  if (input.schedulingFulfillmentIssueSubtype) {
    return patientSchedulingSubtypeCopy[input.schedulingFulfillmentIssueSubtype] ?? null;
  }

  return null;
}

const patientShipmentSubtypeCopy: Partial<Record<ShipmentIssueSubtype, string>> = {
  carrier_scan_missing: "The pharmacy team is checking a shipment tracking issue before this delivery can be completed.",
  delivery_failed: "The pharmacy team is working through a failed delivery before this shipment can be completed.",
  damaged_in_transit: "The pharmacy team is reviewing reported transit damage before this shipment can be completed.",
  temperature_excursion: "The pharmacy team is reviewing a shipment handling issue before this delivery can be completed.",
  returned_to_sender: "The pharmacy team is reviewing a returned shipment before this prescription can be completed.",
  signature_failed: "The pharmacy team is coordinating a missed signature step before this shipment can be completed.",
  other: "The pharmacy team is working through a shipment issue before this delivery can be completed."
};

const patientShipmentResolutionCopy: Partial<Record<ShipmentResolution, string>> = {
  tracking_restored: "Tracking is updated again and the pharmacy team can keep monitoring your shipment.",
  redelivery_scheduled: "Your shipment was rescheduled for delivery and the pharmacy team is continuing to monitor it.",
  pickup_converted: "The pharmacy team arranged a pickup option so you can still receive this prescription.",
  replacement_required: "The pharmacy team is reviewing a replacement shipment for this prescription.",
  returned_to_sender_confirmed: "The pharmacy team confirmed the shipment return and is reviewing the next step.",
  patient_action_required: "The pharmacy team may need one more delivery confirmation from you before this shipment can be completed."
};

export function getPatientShipmentDelayDetail(input: {
  reason?: PrescriptionWorkflowReason;
  shipmentIssueSubtype?: ShipmentIssueSubtype;
  shipmentResolution?: ShipmentResolution;
}) {
  if (input.reason !== "shipment_exception") {
    return null;
  }

  if (input.shipmentResolution) {
    return patientShipmentResolutionCopy[input.shipmentResolution] ?? null;
  }

  if (input.shipmentIssueSubtype) {
    return patientShipmentSubtypeCopy[input.shipmentIssueSubtype] ?? null;
  }

  return null;
}

export function buildPatientNotificationMessage(
  event: Extract<DomainEvent, { eventType: "prescription.created" | "prescription.status_changed" }>
) {
  if (event.eventType === "prescription.created") {
    return `${patientStatusCopy.received} Reference ID: ${event.payload.prescriptionId}.`;
  }

  if (event.payload.toStatus === "shipped") {
    const shipmentParts = [
      event.payload.shipmentCarrier ? `Carrier: ${event.payload.shipmentCarrier}.` : "",
      event.payload.trackingNumber ? `Tracking: ${event.payload.trackingNumber}.` : "",
      event.payload.estimatedDeliveryDate ? `Estimated delivery: ${event.payload.estimatedDeliveryDate}.` : ""
    ].filter(Boolean);

    return `${patientStatusCopy.shipped} Reference ID: ${event.payload.prescriptionId}. ${shipmentParts.join(" ")}`.trim();
  }

  return `${patientStatusCopy[event.payload.toStatus]} Reference ID: ${event.payload.prescriptionId}.`;
}

export function buildPatientShipmentProgressMessage(input: {
  prescriptionId: string;
  shipmentProgress: ShipmentProgress;
  estimatedDeliveryDate?: string;
  deliveredAt?: string;
}) {
  const base = `${patientShipmentProgressCopy[input.shipmentProgress]} Reference ID: ${input.prescriptionId}.`;

  if (input.shipmentProgress === "delivered" && input.deliveredAt) {
    return `${base} Delivered at: ${input.deliveredAt}.`;
  }

  if (input.estimatedDeliveryDate && input.shipmentProgress !== "delivered") {
    return `${base} Estimated delivery: ${input.estimatedDeliveryDate}.`;
  }

  return base;
}

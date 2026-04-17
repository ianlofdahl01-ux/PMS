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

const patientWorkflowReasonCopy: Partial<Record<PrescriptionWorkflowReason, string>> = {
  insurance_issue: "We are working through a coverage or insurance question before we can continue.",
  fulfillment_delay: "We are coordinating the delivery or pickup details needed before the pharmacy team can continue.",
  shipment_exception: "We are working through a delivery problem with the shipment before this prescription can be completed.",
  patient_response: "We need one more response from you before the pharmacy team can continue.",
  payment_outreach: "We need to confirm payment details before the pharmacy team can continue.",
  provider_question: "We are waiting on information from your prescriber before the pharmacy team can continue."
};

export function buildPatientResponseReminderMessage(prescriptionId: string) {
  return `Reminder: we still need your response before the pharmacy team can continue. Reference ID: ${prescriptionId}.`;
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
  prior_authorization: "The pharmacy team is waiting on a prior authorization review from your plan.",
  coverage_denied: "The pharmacy team is reviewing a coverage denial with your plan.",
  formulary_exception: "The pharmacy team is requesting a formulary exception with your plan.",
  step_therapy: "The pharmacy team is checking a step therapy requirement with your plan.",
  plan_limit: "The pharmacy team is reviewing a plan limit before continuing.",
  coordination_of_benefits: "The pharmacy team is confirming how your benefits should be coordinated.",
  member_info_mismatch: "The pharmacy team is checking a mismatch in the coverage information on file.",
  other: "The pharmacy team is reviewing a coverage issue with your plan."
};

const patientInsuranceResolutionCopy: Partial<Record<InsuranceResolution, string>> = {
  approved_by_payer: "Your plan approved the coverage review and the pharmacy team can keep moving this request.",
  authorization_approved: "Your prior authorization review was approved and the pharmacy team can keep moving this request.",
  alternate_benefit_found: "The pharmacy team found an alternate coverage path and can continue the prescription.",
  coverage_denied: "The pharmacy team is still reviewing a coverage denial before the prescription can continue.",
  patient_action_required: "The pharmacy team may need updated coverage information from you before the prescription can continue."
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
  therapy_change_request: "The pharmacy team is reviewing a therapy change request with your prescriber.",
  missing_signature: "The pharmacy team is waiting on an updated prescription from your prescriber.",
  dosage_verification: "The pharmacy team is checking the prescribed dose with your prescriber.",
  refill_approval: "The pharmacy team is waiting on refill approval from your prescriber.",
  substitution_approval: "The pharmacy team is requesting approval for a medication substitution from your prescriber.",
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
  manufacturer_backorder: "The pharmacy team is working through a manufacturer backorder before this prescription can continue.",
  local_out_of_stock: "The pharmacy team is waiting for stock to become available before this prescription can continue.",
  cold_chain_delay: "The pharmacy team is monitoring a supply delay before this prescription can continue.",
  partial_fill_only: "The pharmacy team is reviewing a partial-fill supply situation before this prescription can continue.",
  ndc_substitution_review: "The pharmacy team is reviewing an alternate stock option before this prescription can continue.",
  supplier_delay: "The pharmacy team is waiting on an updated supplier delivery timeline before this prescription can continue.",
  damaged_inventory: "The pharmacy team is replacing damaged inventory before this prescription can continue.",
  other: "The pharmacy team is working through an inventory issue before this prescription can continue."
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
  delivery_window_coordination: "The pharmacy team is coordinating a delivery window before this prescription can continue.",
  pickup_appointment_needed: "The pharmacy team is coordinating a pickup appointment before this prescription can continue.",
  address_confirmation: "The pharmacy team is confirming the delivery details on file before this prescription can continue.",
  signature_requirement: "The pharmacy team is coordinating a required signature step before this prescription can continue.",
  courier_capacity_delay: "The pharmacy team is waiting on courier availability before this prescription can continue.",
  weather_disruption: "The pharmacy team is monitoring a delivery disruption before this prescription can continue.",
  missed_handoff: "The pharmacy team is rescheduling a missed pickup or delivery handoff before this prescription can continue.",
  other: "The pharmacy team is coordinating fulfillment details before this prescription can continue."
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

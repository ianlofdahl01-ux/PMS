import type { PrescriptionStatus, PrescriptionWorkflowState } from "./events";
import type { PatientResponseFollowUpSummary } from "./intake";

export type PrescriptionWorkflowReason =
  | "clinical_review"
  | "insurance_issue"
  | "inventory_shortage"
  | "fulfillment_delay"
  | "shipment_exception"
  | "provider_question"
  | "patient_response"
  | "payment_outreach"
  | "other";

export type OutreachChannel = "phone" | "sms" | "email" | "portal" | "other";

export type InsuranceIssueSubtype =
  | "prior_authorization"
  | "coverage_denied"
  | "formulary_exception"
  | "step_therapy"
  | "plan_limit"
  | "coordination_of_benefits"
  | "member_info_mismatch"
  | "other";

export type PayerOutreachChannel = "phone" | "fax" | "portal" | "email" | "other";

export type InsuranceResolution =
  | "approved_by_payer"
  | "authorization_approved"
  | "alternate_benefit_found"
  | "coverage_denied"
  | "patient_action_required";

export type PrescriberIssueSubtype =
  | "clarification_needed"
  | "therapy_change_request"
  | "missing_signature"
  | "dosage_verification"
  | "refill_approval"
  | "substitution_approval"
  | "patient_safety_question"
  | "other";

export type PrescriberOutreachChannel = "phone" | "fax" | "ehr" | "email" | "other";

export type PrescriberResolution =
  | "clarification_received"
  | "change_approved"
  | "refill_approved"
  | "prescriber_denied"
  | "patient_action_required";

export type InventoryIssueSubtype =
  | "manufacturer_backorder"
  | "local_out_of_stock"
  | "cold_chain_delay"
  | "partial_fill_only"
  | "ndc_substitution_review"
  | "supplier_delay"
  | "damaged_inventory"
  | "other";

export type SupplierOutreachChannel = "phone" | "portal" | "email" | "wholesaler_api" | "other";

export type InventoryResolution =
  | "stock_confirmed"
  | "restock_eta_confirmed"
  | "partial_fill_available"
  | "substitution_available"
  | "inventory_unavailable"
  | "patient_action_required";

export type SchedulingFulfillmentIssueSubtype =
  | "delivery_window_coordination"
  | "pickup_appointment_needed"
  | "address_confirmation"
  | "signature_requirement"
  | "courier_capacity_delay"
  | "weather_disruption"
  | "missed_handoff"
  | "other";

export type SchedulingOutreachChannel = "courier" | "phone" | "sms" | "email" | "portal" | "other";

export type SchedulingFulfillmentResolution =
  | "delivery_scheduled"
  | "pickup_scheduled"
  | "address_confirmed"
  | "rescheduled_after_miss"
  | "unable_to_schedule"
  | "patient_action_required";

export type ShipmentIssueSubtype =
  | "carrier_scan_missing"
  | "delivery_failed"
  | "damaged_in_transit"
  | "temperature_excursion"
  | "returned_to_sender"
  | "signature_failed"
  | "other";

export type CarrierOutreachChannel = "carrier_portal" | "phone" | "email" | "patient" | "other";

export type ShipmentResolution =
  | "tracking_restored"
  | "redelivery_scheduled"
  | "pickup_converted"
  | "replacement_required"
  | "returned_to_sender_confirmed"
  | "patient_action_required";

export type OutreachResolution =
  | "resolved_after_reply"
  | "closed_alternate_channel"
  | "unable_to_reach";

export type PrescriptionRecord = {
  id: string;
  patientId: string;
  medicationName: string;
  quantity: number;
  status: PrescriptionStatus;
  createdAt: string;
  notes: string;
  assignedPharmacistUsername?: string;
  shipmentCarrier?: string;
  trackingNumber?: string;
  estimatedDeliveryDate?: string;
  shippedAt?: string;
  workflowState: PrescriptionWorkflowState;
  workflowStateReason?: PrescriptionWorkflowReason;
  workflowStateNote?: string;
  workflowStateUpdatedAt?: string;
  workflowStateUpdatedBy?: string;
  snoozedUntil?: string;
  insuranceIssueSubtype?: InsuranceIssueSubtype;
  insuranceResolution?: InsuranceResolution;
  insuranceResolutionNote?: string;
  insuranceResolvedAt?: string;
  insuranceResolvedBy?: string;
  prescriberIssueSubtype?: PrescriberIssueSubtype;
  prescriberResolution?: PrescriberResolution;
  prescriberResolutionNote?: string;
  prescriberResolvedAt?: string;
  prescriberResolvedBy?: string;
  inventoryIssueSubtype?: InventoryIssueSubtype;
  inventoryResolution?: InventoryResolution;
  inventoryResolutionNote?: string;
  inventoryResolvedAt?: string;
  inventoryResolvedBy?: string;
  schedulingFulfillmentIssueSubtype?: SchedulingFulfillmentIssueSubtype;
  schedulingFulfillmentResolution?: SchedulingFulfillmentResolution;
  schedulingFulfillmentResolutionNote?: string;
  schedulingFulfillmentResolvedAt?: string;
  schedulingFulfillmentResolvedBy?: string;
  shipmentIssueSubtype?: ShipmentIssueSubtype;
  shipmentResolution?: ShipmentResolution;
  shipmentResolutionNote?: string;
  shipmentResolvedAt?: string;
  shipmentResolvedBy?: string;
  outreachResolution?: OutreachResolution;
  outreachResolutionNote?: string;
  outreachResolvedAt?: string;
  outreachResolvedBy?: string;
};

export type CreatePrescriptionInput = {
  patientId: string;
  medicationName: string;
  quantity: number;
  notes: string;
};

export type UpdatePrescriptionStatusInput = {
  status: PrescriptionStatus;
  note?: string;
  shipmentCarrier?: string;
  trackingNumber?: string;
  estimatedDeliveryDate?: string;
};

export type UpdatePrescriptionWorkflowInput = {
  workflowState: PrescriptionWorkflowState;
  reason?: PrescriptionWorkflowReason;
  insuranceIssueSubtype?: InsuranceIssueSubtype;
  prescriberIssueSubtype?: PrescriberIssueSubtype;
  inventoryIssueSubtype?: InventoryIssueSubtype;
  schedulingFulfillmentIssueSubtype?: SchedulingFulfillmentIssueSubtype;
  shipmentIssueSubtype?: ShipmentIssueSubtype;
  note?: string;
  snoozedUntil?: string;
};

export type PrescriptionStatusHistoryEntry = {
  status: PrescriptionStatus;
  occurredAt: string;
  note?: string;
};

export type PrescriptionStatusView = {
  prescription: PrescriptionRecord;
  history: PrescriptionStatusHistoryEntry[];
  patientResponseFollowUp?: PatientResponseFollowUpSummary;
};

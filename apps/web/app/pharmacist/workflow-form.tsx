"use client";

import { useActionState, useEffect, useState } from "react";
import type {
  InsuranceIssueSubtype,
  InventoryIssueSubtype,
  PrescriberIssueSubtype,
  PrescriptionRecord,
  PrescriptionWorkflowReason,
  PrescriptionWorkflowState,
  ShipmentIssueSubtype,
  SchedulingFulfillmentIssueSubtype
} from "../../../../packages/shared-contracts/src";
import { updatePrescriptionWorkflow } from "./actions";

const workflowStateOptions: Array<{ value: PrescriptionWorkflowState; label: string }> = [
  { value: "pending", label: "Resume queue" },
  { value: "in_progress", label: "Start review" },
  { value: "paused", label: "Snooze with reason" },
  { value: "blocked", label: "Escalate blocker" }
];

const workflowReasonOptions: Array<{ value: PrescriptionWorkflowReason; label: string }> = [
  { value: "clinical_review", label: "Clinical review" },
  { value: "insurance_issue", label: "Insurance issue" },
  { value: "inventory_shortage", label: "Inventory shortage" },
  { value: "fulfillment_delay", label: "Scheduling or fulfillment delay" },
  { value: "shipment_exception", label: "Shipment exception" },
  { value: "provider_question", label: "Provider question" },
  { value: "patient_response", label: "Patient response" },
  { value: "payment_outreach", label: "Payment outreach" },
  { value: "other", label: "Other" }
];

const insuranceIssueSubtypeOptions: Array<{ value: InsuranceIssueSubtype; label: string }> = [
  { value: "prior_authorization", label: "Prior authorization" },
  { value: "coverage_denied", label: "Coverage denied" },
  { value: "formulary_exception", label: "Formulary exception" },
  { value: "step_therapy", label: "Step therapy" },
  { value: "plan_limit", label: "Plan limit" },
  { value: "coordination_of_benefits", label: "Coordination of benefits" },
  { value: "member_info_mismatch", label: "Member info mismatch" },
  { value: "other", label: "Other" }
];

const prescriberIssueSubtypeOptions: Array<{ value: PrescriberIssueSubtype; label: string }> = [
  { value: "clarification_needed", label: "Clarification needed" },
  { value: "therapy_change_request", label: "Therapy change request" },
  { value: "missing_signature", label: "Missing signature" },
  { value: "dosage_verification", label: "Dosage verification" },
  { value: "refill_approval", label: "Refill approval" },
  { value: "substitution_approval", label: "Substitution approval" },
  { value: "patient_safety_question", label: "Patient safety question" },
  { value: "other", label: "Other" }
];

const inventoryIssueSubtypeOptions: Array<{ value: InventoryIssueSubtype; label: string }> = [
  { value: "manufacturer_backorder", label: "Manufacturer backorder" },
  { value: "local_out_of_stock", label: "Local out of stock" },
  { value: "cold_chain_delay", label: "Cold chain delay" },
  { value: "partial_fill_only", label: "Partial fill only" },
  { value: "ndc_substitution_review", label: "NDC substitution review" },
  { value: "supplier_delay", label: "Supplier delay" },
  { value: "damaged_inventory", label: "Damaged inventory" },
  { value: "other", label: "Other" }
];

const schedulingFulfillmentIssueSubtypeOptions: Array<{ value: SchedulingFulfillmentIssueSubtype; label: string }> = [
  { value: "delivery_window_coordination", label: "Delivery window coordination" },
  { value: "pickup_appointment_needed", label: "Pickup appointment needed" },
  { value: "address_confirmation", label: "Address confirmation" },
  { value: "signature_requirement", label: "Signature requirement" },
  { value: "courier_capacity_delay", label: "Courier capacity delay" },
  { value: "weather_disruption", label: "Weather disruption" },
  { value: "missed_handoff", label: "Missed handoff" },
  { value: "other", label: "Other" }
];
const shipmentIssueSubtypeOptions: Array<{ value: ShipmentIssueSubtype; label: string }> = [
  { value: "carrier_scan_missing", label: "Carrier scan missing" },
  { value: "delivery_failed", label: "Delivery failed" },
  { value: "damaged_in_transit", label: "Damaged in transit" },
  { value: "temperature_excursion", label: "Temperature excursion" },
  { value: "returned_to_sender", label: "Returned to sender" },
  { value: "signature_failed", label: "Signature failed" },
  { value: "other", label: "Other" }
];

type PharmacistWorkflowFormProps = {
  prescription: PrescriptionRecord;
};

function buildDefaultSnoozeTime() {
  const date = new Date(Date.now() + 2 * 60 * 60 * 1000);
  const timezoneOffsetMs = date.getTimezoneOffset() * 60 * 1000;
  return new Date(date.getTime() - timezoneOffsetMs).toISOString().slice(0, 16);
}

function buildPatientAskPlaceholder(reason: PrescriptionWorkflowReason | "") {
  switch (reason) {
    case "patient_response":
      return "Example: Confirm your delivery address, callback number, or any other detail the team requested.";
    case "payment_outreach":
      return "Example: Ask the patient to confirm card, billing, or payment callback details.";
    default:
      return "Example: Enter the exact patient-facing ask that should appear on the status page.";
  }
}

export function PharmacistWorkflowForm({ prescription }: PharmacistWorkflowFormProps) {
  const [actionState, formAction] = useActionState(updatePrescriptionWorkflow, {});
  const [workflowState, setWorkflowState] = useState<PrescriptionWorkflowState>(prescription.workflowState ?? "pending");
  const [reason, setReason] = useState<PrescriptionWorkflowReason | "">((prescription.workflowStateReason as PrescriptionWorkflowReason | undefined) ?? "");
  const [insuranceIssueSubtype, setInsuranceIssueSubtype] = useState<InsuranceIssueSubtype | "">(
    (prescription.insuranceIssueSubtype as InsuranceIssueSubtype | undefined) ?? ""
  );
  const [prescriberIssueSubtype, setPrescriberIssueSubtype] = useState<PrescriberIssueSubtype | "">(
    (prescription.prescriberIssueSubtype as PrescriberIssueSubtype | undefined) ?? ""
  );
  const [inventoryIssueSubtype, setInventoryIssueSubtype] = useState<InventoryIssueSubtype | "">(
    (prescription.inventoryIssueSubtype as InventoryIssueSubtype | undefined) ?? ""
  );
  const [schedulingFulfillmentIssueSubtype, setSchedulingFulfillmentIssueSubtype] =
    useState<SchedulingFulfillmentIssueSubtype | "">(
      (prescription.schedulingFulfillmentIssueSubtype as SchedulingFulfillmentIssueSubtype | undefined) ?? ""
    );
  const [shipmentIssueSubtype, setShipmentIssueSubtype] = useState<ShipmentIssueSubtype | "">(
    (prescription.shipmentIssueSubtype as ShipmentIssueSubtype | undefined) ?? ""
  );
  const [note, setNote] = useState(prescription.workflowStateNote ?? "");
  const [patientFacingAsk, setPatientFacingAsk] = useState(prescription.patientFacingAsk ?? "");
  const [snoozedUntil, setSnoozedUntil] = useState(
    prescription.snoozedUntil ? prescription.snoozedUntil.slice(0, 16) : buildDefaultSnoozeTime()
  );
  const [clientError, setClientError] = useState("");
  const requiresReason = workflowState === "paused" || workflowState === "blocked";
  const requiresInsuranceSubtype = requiresReason && reason === "insurance_issue";
  const requiresPrescriberSubtype = requiresReason && reason === "provider_question";
  const requiresInventorySubtype = requiresReason && reason === "inventory_shortage";
  const requiresSchedulingSubtype = requiresReason && reason === "fulfillment_delay";
  const requiresShipmentSubtype = requiresReason && reason === "shipment_exception";
  const requiresSnoozeTime = workflowState === "paused";
  const requiresPatientFacingAsk =
    requiresReason && (reason === "patient_response" || reason === "payment_outreach");
  const visibleError = clientError || actionState.error;

  useEffect(() => {
    if (!requiresReason) {
      setReason("");
      setInsuranceIssueSubtype("");
      setPrescriberIssueSubtype("");
      setInventoryIssueSubtype("");
      setSchedulingFulfillmentIssueSubtype("");
      setShipmentIssueSubtype("");
      setPatientFacingAsk("");
      if (workflowState === "pending" || workflowState === "in_progress") {
        setNote("");
      }
    }

    if (!requiresSnoozeTime) {
      setSnoozedUntil(buildDefaultSnoozeTime());
    }
  }, [requiresReason, requiresSnoozeTime, workflowState]);

  return (
    <form
      action={formAction}
      className="queueForm"
      onSubmit={(event) => {
        const errors: string[] = [];

        if (requiresReason && !reason) {
          errors.push("Select a workflow reason");
        }

        if (requiresReason && !note.trim()) {
          errors.push("add a workflow note");
        }

        if (requiresInsuranceSubtype && !insuranceIssueSubtype) {
          errors.push("choose an insurance subtype");
        }

        if (requiresPrescriberSubtype && !prescriberIssueSubtype) {
          errors.push("choose a prescriber subtype");
        }

        if (requiresInventorySubtype && !inventoryIssueSubtype) {
          errors.push("choose an inventory subtype");
        }

        if (requiresSchedulingSubtype && !schedulingFulfillmentIssueSubtype) {
          errors.push("choose a scheduling or fulfillment subtype");
        }

        if (requiresShipmentSubtype && !shipmentIssueSubtype) {
          errors.push("choose a shipment subtype");
        }

        if (requiresSnoozeTime && !snoozedUntil.trim()) {
          errors.push("choose when to resume");
        }

        if (requiresPatientFacingAsk && !patientFacingAsk.trim()) {
          errors.push("enter the patient-facing ask");
        }

        if (errors.length > 0) {
          event.preventDefault();
          setClientError(errors.join(" and "));
          return;
        }

        setClientError("");
      }}
    >
      <input type="hidden" name="prescriptionId" value={prescription.id} />
      <label>
        Execution control
        <select
          name="workflowState"
          value={workflowState}
          onChange={(event) => {
            setWorkflowState(event.target.value as PrescriptionWorkflowState);
            setClientError("");
          }}
        >
          {workflowStateOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      {prescription.workflowStateUpdatedBy === "patient" ? (
        <p className="mutedCopy">A patient reply was received on this prescription. Resume or pick up review when you are ready.</p>
      ) : null}
      <label>
        Execution reason
        <select
          name="reason"
          value={reason}
          onChange={(event) => setReason(event.target.value as PrescriptionWorkflowReason | "")}
          disabled={!requiresReason}
        >
          <option value="">Select a reason</option>
          {workflowReasonOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Insurance subtype
        <select
          name="insuranceIssueSubtype"
          value={insuranceIssueSubtype}
          onChange={(event) => setInsuranceIssueSubtype(event.target.value as InsuranceIssueSubtype | "")}
          disabled={!requiresInsuranceSubtype}
        >
          <option value="">Select a subtype</option>
          {insuranceIssueSubtypeOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Prescriber subtype
        <select
          name="prescriberIssueSubtype"
          value={prescriberIssueSubtype}
          onChange={(event) => setPrescriberIssueSubtype(event.target.value as PrescriberIssueSubtype | "")}
          disabled={!requiresPrescriberSubtype}
        >
          <option value="">Select a subtype</option>
          {prescriberIssueSubtypeOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Inventory subtype
        <select
          name="inventoryIssueSubtype"
          value={inventoryIssueSubtype}
          onChange={(event) => setInventoryIssueSubtype(event.target.value as InventoryIssueSubtype | "")}
          disabled={!requiresInventorySubtype}
        >
          <option value="">Select a subtype</option>
          {inventoryIssueSubtypeOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Scheduling or fulfillment subtype
        <select
          name="schedulingFulfillmentIssueSubtype"
          value={schedulingFulfillmentIssueSubtype}
          onChange={(event) =>
            setSchedulingFulfillmentIssueSubtype(event.target.value as SchedulingFulfillmentIssueSubtype | "")
          }
          disabled={!requiresSchedulingSubtype}
        >
          <option value="">Select a subtype</option>
          {schedulingFulfillmentIssueSubtypeOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Shipment subtype
        <select
          name="shipmentIssueSubtype"
          value={shipmentIssueSubtype}
          onChange={(event) => setShipmentIssueSubtype(event.target.value as ShipmentIssueSubtype | "")}
          disabled={!requiresShipmentSubtype}
        >
          <option value="">Select a subtype</option>
          {shipmentIssueSubtypeOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Team note
        <textarea
          name="note"
          rows={3}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder={
            workflowState === "in_progress"
              ? "Optional note about what you're working now."
              : "Required when snoozing or escalating a blocker."
          }
        />
      </label>
      <label>
        Patient-facing ask
        <textarea
          name="patientFacingAsk"
          rows={2}
          value={patientFacingAsk}
          onChange={(event) => setPatientFacingAsk(event.target.value)}
          readOnly={!requiresPatientFacingAsk}
          placeholder={buildPatientAskPlaceholder(reason)}
        />
      </label>
      <label>
        Snoozed until
        <input
          name="snoozedUntil"
          type="datetime-local"
          value={snoozedUntil}
          onChange={(event) => setSnoozedUntil(event.target.value)}
          disabled={!requiresSnoozeTime}
        />
      </label>
      {workflowState === "paused" ? (
        <p className="mutedCopy">Paused prescriptions move into a watch queue until the selected resume time.</p>
      ) : null}
      {workflowState === "blocked" ? (
        <p className="mutedCopy">Blocked prescriptions leave the active SLA lane and surface in the blocker watch queue.</p>
      ) : null}
      {workflowState === "in_progress" ? (
        <p className="mutedCopy">Use in progress when you have actively picked up the prescription for execution.</p>
      ) : null}
      {visibleError ? <p className="errorCopy">{visibleError}</p> : null}
      <button type="submit">Save execution state</button>
    </form>
  );
}

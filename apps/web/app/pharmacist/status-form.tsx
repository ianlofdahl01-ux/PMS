"use client";

import { useActionState, useState } from "react";
import type { PrescriptionRecord, PrescriptionStatus } from "../../../../packages/shared-contracts/src";
import { updatePrescriptionReviewStatus } from "./actions";

const reviewStatuses: PrescriptionStatus[] = [
  "received",
  "under_review",
  "payment_pending",
  "ready_for_fulfillment",
  "shipped"
];

type PharmacistStatusFormProps = {
  prescription: PrescriptionRecord;
};

export function PharmacistStatusForm({ prescription }: PharmacistStatusFormProps) {
  const [actionState, formAction] = useActionState(updatePrescriptionReviewStatus, {});
  const [status, setStatus] = useState<PrescriptionStatus>(prescription.status);
  const [note, setNote] = useState("");
  const [shipmentCarrier, setShipmentCarrier] = useState(prescription.shipmentCarrier ?? "");
  const [trackingNumber, setTrackingNumber] = useState(prescription.trackingNumber ?? "");
  const [estimatedDeliveryDate, setEstimatedDeliveryDate] = useState(prescription.estimatedDeliveryDate ?? "");
  const [clientError, setClientError] = useState("");
  const requiresShipmentDetails = status === "shipped";
  const visibleError = clientError || actionState.error;

  return (
    <form
      action={formAction}
      className="queueForm"
      onSubmit={(event) => {
        if (!requiresShipmentDetails) {
          setClientError("");
          return;
        }

        const missingFields: string[] = [];

        if (!shipmentCarrier.trim()) {
          missingFields.push("shipment carrier");
        }

        if (!trackingNumber.trim()) {
          missingFields.push("tracking number");
        }

        if (missingFields.length > 0) {
          event.preventDefault();
          setClientError(`Add ${missingFields.join(" and ")} before marking this prescription as shipped.`);
          return;
        }

        setClientError("");
      }}
    >
      <input type="hidden" name="prescriptionId" value={prescription.id} />
      <label>
        Update status
        <select
          name="status"
          value={status}
          onChange={(event) => {
            setStatus(event.target.value as PrescriptionStatus);
            if (event.target.value !== "shipped") {
              setClientError("");
            }
          }}
        >
          {reviewStatuses.map((nextStatus) => (
            <option key={nextStatus} value={nextStatus}>
              {nextStatus}
            </option>
          ))}
        </select>
      </label>
      <label>
        Workflow note
        <textarea
          name="note"
          rows={3}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder="Optional note for the next team member or patient-facing timeline."
        />
      </label>
      <label>
        Shipment carrier
        <input
          name="shipmentCarrier"
          type="text"
          value={shipmentCarrier}
          onChange={(event) => setShipmentCarrier(event.target.value)}
          disabled={!requiresShipmentDetails}
          required={requiresShipmentDetails}
          aria-required={requiresShipmentDetails}
          placeholder="Required when shipping: UPS, FedEx, USPS"
        />
      </label>
      {!requiresShipmentDetails ? (
        <p className="mutedCopy">Shipment details unlock when this prescription is moved to shipped.</p>
      ) : null}
      <label>
        Tracking number
        <input
          name="trackingNumber"
          type="text"
          value={trackingNumber}
          onChange={(event) => setTrackingNumber(event.target.value)}
          disabled={!requiresShipmentDetails}
          required={requiresShipmentDetails}
          aria-required={requiresShipmentDetails}
          placeholder="Required when shipping"
        />
      </label>
      <label>
        Estimated delivery date
        <input
          name="estimatedDeliveryDate"
          type="date"
          value={estimatedDeliveryDate}
          onChange={(event) => setEstimatedDeliveryDate(event.target.value)}
          disabled={!requiresShipmentDetails}
        />
      </label>
      {requiresShipmentDetails ? (
        <p className="mutedCopy">
          Marking a prescription as shipped requires both a carrier and tracking number.
        </p>
      ) : null}
      {visibleError ? <p className="errorCopy">{visibleError}</p> : null}
      <button type="submit">Save status</button>
    </form>
  );
}

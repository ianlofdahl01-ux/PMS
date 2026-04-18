import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { dataPaths } from "../../../packages/config/src";
import { ensurePostgresSchema, getPostgresPool, isPostgresEnabled } from "../../../packages/config/src/postgres";
import type { PrescriptionRecord } from "../../../packages/shared-contracts/src";

async function ensureFile(filePath: string) {
  await mkdir(path.dirname(filePath), { recursive: true });

  try {
    await readFile(filePath, "utf8");
  } catch {
    await writeFile(filePath, "[]", "utf8");
  }
}

function normalizePrescriptionRecord(prescription: PrescriptionRecord): PrescriptionRecord {
    return {
      ...prescription,
      shipmentProgress: prescription.shipmentProgress ?? undefined,
      shipmentProgressUpdatedAt: prescription.shipmentProgressUpdatedAt ?? undefined,
      deliveredAt: prescription.deliveredAt ?? undefined,
    workflowState: prescription.workflowState ?? "pending",
    workflowStateReason: prescription.workflowStateReason ?? undefined,
    workflowStateNote: prescription.workflowStateNote ?? undefined,
    patientFacingAsk: prescription.patientFacingAsk ?? undefined,
    workflowStateUpdatedAt: prescription.workflowStateUpdatedAt ?? undefined,
    workflowStateUpdatedBy: prescription.workflowStateUpdatedBy ?? undefined,
    snoozedUntil: prescription.snoozedUntil ?? undefined,
    insuranceIssueSubtype: prescription.insuranceIssueSubtype ?? undefined,
    insuranceResolution: prescription.insuranceResolution ?? undefined,
    insuranceResolutionNote: prescription.insuranceResolutionNote ?? undefined,
    insuranceResolvedAt: prescription.insuranceResolvedAt ?? undefined,
    insuranceResolvedBy: prescription.insuranceResolvedBy ?? undefined,
    prescriberIssueSubtype: prescription.prescriberIssueSubtype ?? undefined,
    prescriberResolution: prescription.prescriberResolution ?? undefined,
    prescriberResolutionNote: prescription.prescriberResolutionNote ?? undefined,
    prescriberResolvedAt: prescription.prescriberResolvedAt ?? undefined,
    prescriberResolvedBy: prescription.prescriberResolvedBy ?? undefined,
    inventoryIssueSubtype: prescription.inventoryIssueSubtype ?? undefined,
    inventoryResolution: prescription.inventoryResolution ?? undefined,
    inventoryResolutionNote: prescription.inventoryResolutionNote ?? undefined,
    inventoryResolvedAt: prescription.inventoryResolvedAt ?? undefined,
    inventoryResolvedBy: prescription.inventoryResolvedBy ?? undefined,
    schedulingFulfillmentIssueSubtype: prescription.schedulingFulfillmentIssueSubtype ?? undefined,
    schedulingFulfillmentResolution: prescription.schedulingFulfillmentResolution ?? undefined,
    schedulingFulfillmentResolutionNote: prescription.schedulingFulfillmentResolutionNote ?? undefined,
    schedulingFulfillmentResolvedAt: prescription.schedulingFulfillmentResolvedAt ?? undefined,
    schedulingFulfillmentResolvedBy: prescription.schedulingFulfillmentResolvedBy ?? undefined,
    shipmentIssueSubtype: prescription.shipmentIssueSubtype ?? undefined,
    shipmentResolution: prescription.shipmentResolution ?? undefined,
    shipmentResolutionNote: prescription.shipmentResolutionNote ?? undefined,
    shipmentResolvedAt: prescription.shipmentResolvedAt ?? undefined,
    shipmentResolvedBy: prescription.shipmentResolvedBy ?? undefined,
    outreachResolution: prescription.outreachResolution ?? undefined,
    outreachResolutionNote: prescription.outreachResolutionNote ?? undefined,
    outreachResolvedAt: prescription.outreachResolvedAt ?? undefined,
    outreachResolvedBy: prescription.outreachResolvedBy ?? undefined,
    refillRequestStatus: prescription.refillRequestStatus ?? undefined,
    refillRequestedAt: prescription.refillRequestedAt ?? undefined,
    refillRequestedQuantity: prescription.refillRequestedQuantity ?? undefined,
    refillRequestNote: prescription.refillRequestNote ?? undefined,
    refillReviewedAt: prescription.refillReviewedAt ?? undefined,
    refillReviewedBy: prescription.refillReviewedBy ?? undefined
  };
}

export async function readPrescriptions(): Promise<PrescriptionRecord[]> {
  if (isPostgresEnabled()) {
    await ensurePostgresSchema();
    const result = await getPostgresPool().query(
      `SELECT id, patient_id, medication_name, quantity, status, created_at, notes,
              assigned_pharmacist_username,
              shipment_carrier, tracking_number, estimated_delivery_date, shipped_at, shipment_progress, shipment_progress_updated_at, delivered_at,
              workflow_state, workflow_state_reason, workflow_state_note, patient_facing_ask,
              workflow_state_updated_at, workflow_state_updated_by, snoozed_until,
              insurance_issue_subtype, insurance_resolution, insurance_resolution_note,
              insurance_resolved_at, insurance_resolved_by,
              prescriber_issue_subtype, prescriber_resolution, prescriber_resolution_note,
              prescriber_resolved_at, prescriber_resolved_by,
              inventory_issue_subtype, inventory_resolution, inventory_resolution_note,
              inventory_resolved_at, inventory_resolved_by,
              scheduling_fulfillment_issue_subtype, scheduling_fulfillment_resolution, scheduling_fulfillment_resolution_note,
              scheduling_fulfillment_resolved_at, scheduling_fulfillment_resolved_by,
              shipment_issue_subtype, shipment_resolution, shipment_resolution_note,
              shipment_resolved_at, shipment_resolved_by,
              outreach_resolution, outreach_resolution_note, outreach_resolved_at, outreach_resolved_by,
              refill_request_status, refill_requested_at, refill_requested_quantity, refill_request_note,
              refill_reviewed_at, refill_reviewed_by
       FROM prescriptions
       ORDER BY created_at DESC`
    );

    return result.rows.map((row) => ({
      id: row.id,
      patientId: row.patient_id,
      medicationName: row.medication_name,
      quantity: Number(row.quantity),
      status: row.status,
      createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
      notes: row.notes,
      assignedPharmacistUsername: row.assigned_pharmacist_username ?? undefined,
      shipmentCarrier: row.shipment_carrier ?? undefined,
      trackingNumber: row.tracking_number ?? undefined,
      estimatedDeliveryDate:
        row.estimated_delivery_date instanceof Date
          ? row.estimated_delivery_date.toISOString().slice(0, 10)
          : row.estimated_delivery_date ?? undefined,
      shippedAt: row.shipped_at instanceof Date ? row.shipped_at.toISOString() : row.shipped_at ?? undefined,
      shipmentProgress: row.shipment_progress ?? undefined,
      shipmentProgressUpdatedAt:
        row.shipment_progress_updated_at instanceof Date
          ? row.shipment_progress_updated_at.toISOString()
          : row.shipment_progress_updated_at ?? undefined,
      deliveredAt: row.delivered_at instanceof Date ? row.delivered_at.toISOString() : row.delivered_at ?? undefined,
      workflowState: row.workflow_state ?? "pending",
      workflowStateReason: row.workflow_state_reason ?? undefined,
      workflowStateNote: row.workflow_state_note ?? undefined,
      patientFacingAsk: row.patient_facing_ask ?? undefined,
      workflowStateUpdatedAt:
        row.workflow_state_updated_at instanceof Date
          ? row.workflow_state_updated_at.toISOString()
          : row.workflow_state_updated_at ?? undefined,
      workflowStateUpdatedBy: row.workflow_state_updated_by ?? undefined,
      snoozedUntil:
        row.snoozed_until instanceof Date ? row.snoozed_until.toISOString() : row.snoozed_until ?? undefined,
      insuranceIssueSubtype: row.insurance_issue_subtype ?? undefined,
      insuranceResolution: row.insurance_resolution ?? undefined,
      insuranceResolutionNote: row.insurance_resolution_note ?? undefined,
      insuranceResolvedAt:
        row.insurance_resolved_at instanceof Date
          ? row.insurance_resolved_at.toISOString()
          : row.insurance_resolved_at ?? undefined,
      insuranceResolvedBy: row.insurance_resolved_by ?? undefined,
      prescriberIssueSubtype: row.prescriber_issue_subtype ?? undefined,
      prescriberResolution: row.prescriber_resolution ?? undefined,
      prescriberResolutionNote: row.prescriber_resolution_note ?? undefined,
      prescriberResolvedAt:
        row.prescriber_resolved_at instanceof Date
          ? row.prescriber_resolved_at.toISOString()
          : row.prescriber_resolved_at ?? undefined,
      prescriberResolvedBy: row.prescriber_resolved_by ?? undefined,
      inventoryIssueSubtype: row.inventory_issue_subtype ?? undefined,
      inventoryResolution: row.inventory_resolution ?? undefined,
      inventoryResolutionNote: row.inventory_resolution_note ?? undefined,
      inventoryResolvedAt:
        row.inventory_resolved_at instanceof Date
          ? row.inventory_resolved_at.toISOString()
          : row.inventory_resolved_at ?? undefined,
      inventoryResolvedBy: row.inventory_resolved_by ?? undefined,
      schedulingFulfillmentIssueSubtype: row.scheduling_fulfillment_issue_subtype ?? undefined,
      schedulingFulfillmentResolution: row.scheduling_fulfillment_resolution ?? undefined,
      schedulingFulfillmentResolutionNote: row.scheduling_fulfillment_resolution_note ?? undefined,
      schedulingFulfillmentResolvedAt:
        row.scheduling_fulfillment_resolved_at instanceof Date
          ? row.scheduling_fulfillment_resolved_at.toISOString()
          : row.scheduling_fulfillment_resolved_at ?? undefined,
      schedulingFulfillmentResolvedBy: row.scheduling_fulfillment_resolved_by ?? undefined,
      shipmentIssueSubtype: row.shipment_issue_subtype ?? undefined,
      shipmentResolution: row.shipment_resolution ?? undefined,
      shipmentResolutionNote: row.shipment_resolution_note ?? undefined,
      shipmentResolvedAt:
        row.shipment_resolved_at instanceof Date
          ? row.shipment_resolved_at.toISOString()
          : row.shipment_resolved_at ?? undefined,
      shipmentResolvedBy: row.shipment_resolved_by ?? undefined,
      outreachResolution: row.outreach_resolution ?? undefined,
      outreachResolutionNote: row.outreach_resolution_note ?? undefined,
      outreachResolvedAt:
        row.outreach_resolved_at instanceof Date
          ? row.outreach_resolved_at.toISOString()
          : row.outreach_resolved_at ?? undefined,
      outreachResolvedBy: row.outreach_resolved_by ?? undefined,
      refillRequestStatus: row.refill_request_status ?? undefined,
      refillRequestedAt:
        row.refill_requested_at instanceof Date
          ? row.refill_requested_at.toISOString()
          : row.refill_requested_at ?? undefined,
      refillRequestedQuantity:
        typeof row.refill_requested_quantity === "number"
          ? row.refill_requested_quantity
          : row.refill_requested_quantity ?? undefined,
      refillRequestNote: row.refill_request_note ?? undefined,
      refillReviewedAt:
        row.refill_reviewed_at instanceof Date
          ? row.refill_reviewed_at.toISOString()
          : row.refill_reviewed_at ?? undefined,
      refillReviewedBy: row.refill_reviewed_by ?? undefined
    }));
  }

  await ensureFile(dataPaths.prescriptions);
  const contents = await readFile(dataPaths.prescriptions, "utf8");
  return (JSON.parse(contents) as PrescriptionRecord[]).map(normalizePrescriptionRecord);
}

export async function writePrescriptions(prescriptions: PrescriptionRecord[]) {
  if (isPostgresEnabled()) {
    await ensurePostgresSchema();
    const pool = getPostgresPool();

    await pool.query("BEGIN");

    try {
      await pool.query("DELETE FROM prescriptions");

      for (const prescription of prescriptions) {
        await pool.query(
          `INSERT INTO prescriptions (
             id, patient_id, medication_name, quantity, status, created_at, notes,
             assigned_pharmacist_username,
             shipment_carrier, tracking_number, estimated_delivery_date, shipped_at, shipment_progress, shipment_progress_updated_at, delivered_at,
             workflow_state, workflow_state_reason, workflow_state_note, patient_facing_ask,
             workflow_state_updated_at, workflow_state_updated_by, snoozed_until,
             insurance_issue_subtype, insurance_resolution, insurance_resolution_note,
             insurance_resolved_at, insurance_resolved_by,
             prescriber_issue_subtype, prescriber_resolution, prescriber_resolution_note,
             prescriber_resolved_at, prescriber_resolved_by,
             inventory_issue_subtype, inventory_resolution, inventory_resolution_note,
             inventory_resolved_at, inventory_resolved_by,
             scheduling_fulfillment_issue_subtype, scheduling_fulfillment_resolution, scheduling_fulfillment_resolution_note,
             scheduling_fulfillment_resolved_at, scheduling_fulfillment_resolved_by,
             shipment_issue_subtype, shipment_resolution, shipment_resolution_note,
             shipment_resolved_at, shipment_resolved_by,
             outreach_resolution, outreach_resolution_note, outreach_resolved_at, outreach_resolved_by,
             refill_request_status, refill_requested_at, refill_requested_quantity, refill_request_note,
             refill_reviewed_at, refill_reviewed_by
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27, $28, $29, $30, $31, $32, $33, $34, $35, $36, $37, $38, $39, $40, $41, $42, $43, $44, $45, $46, $47, $48, $49, $50, $51, $52, $53, $54, $55, $56, $57)`,
          [
            prescription.id,
            prescription.patientId,
            prescription.medicationName,
            prescription.quantity,
            prescription.status,
            prescription.createdAt,
            prescription.notes,
            prescription.assignedPharmacistUsername ?? null,
            prescription.shipmentCarrier ?? null,
            prescription.trackingNumber ?? null,
            prescription.estimatedDeliveryDate ?? null,
            prescription.shippedAt ?? null,
            prescription.shipmentProgress ?? null,
            prescription.shipmentProgressUpdatedAt ?? null,
            prescription.deliveredAt ?? null,
            prescription.workflowState ?? "pending",
            prescription.workflowStateReason ?? null,
            prescription.workflowStateNote ?? null,
            prescription.patientFacingAsk ?? null,
            prescription.workflowStateUpdatedAt ?? null,
            prescription.workflowStateUpdatedBy ?? null,
            prescription.snoozedUntil ?? null,
            prescription.insuranceIssueSubtype ?? null,
            prescription.insuranceResolution ?? null,
            prescription.insuranceResolutionNote ?? null,
            prescription.insuranceResolvedAt ?? null,
            prescription.insuranceResolvedBy ?? null,
            prescription.prescriberIssueSubtype ?? null,
            prescription.prescriberResolution ?? null,
            prescription.prescriberResolutionNote ?? null,
            prescription.prescriberResolvedAt ?? null,
            prescription.prescriberResolvedBy ?? null,
            prescription.inventoryIssueSubtype ?? null,
            prescription.inventoryResolution ?? null,
            prescription.inventoryResolutionNote ?? null,
            prescription.inventoryResolvedAt ?? null,
            prescription.inventoryResolvedBy ?? null,
            prescription.schedulingFulfillmentIssueSubtype ?? null,
            prescription.schedulingFulfillmentResolution ?? null,
            prescription.schedulingFulfillmentResolutionNote ?? null,
            prescription.schedulingFulfillmentResolvedAt ?? null,
            prescription.schedulingFulfillmentResolvedBy ?? null,
            prescription.shipmentIssueSubtype ?? null,
            prescription.shipmentResolution ?? null,
            prescription.shipmentResolutionNote ?? null,
            prescription.shipmentResolvedAt ?? null,
            prescription.shipmentResolvedBy ?? null,
            prescription.outreachResolution ?? null,
            prescription.outreachResolutionNote ?? null,
            prescription.outreachResolvedAt ?? null,
            prescription.outreachResolvedBy ?? null,
            prescription.refillRequestStatus ?? null,
            prescription.refillRequestedAt ?? null,
            prescription.refillRequestedQuantity ?? null,
            prescription.refillRequestNote ?? null,
            prescription.refillReviewedAt ?? null,
            prescription.refillReviewedBy ?? null
          ]
        );
      }

      await pool.query("COMMIT");
      return;
    } catch (error) {
      await pool.query("ROLLBACK");
      throw error;
    }
  }

  await ensureFile(dataPaths.prescriptions);
  await writeFile(dataPaths.prescriptions, JSON.stringify(prescriptions, null, 2), "utf8");
}

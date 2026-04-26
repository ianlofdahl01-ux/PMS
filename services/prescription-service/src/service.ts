import type {
  CreatePrescriptionInput,
  InsuranceIssueSubtype,
  InsuranceResolution,
  InventoryIssueSubtype,
  InventoryResolution,
  OutreachResolution,
  PrescriberIssueSubtype,
  PrescriberResolution,
  PrescriptionRecord,
  PrescriptionStatus,
  ShipmentProgress,
  PrescriptionWorkflowReason,
  PrescriptionWorkflowState,
  ShipmentIssueSubtype,
  ShipmentResolution,
  SchedulingFulfillmentIssueSubtype,
  SchedulingFulfillmentResolution
} from "../../../packages/shared-contracts/src";
import { readPrescriptions, writePrescriptions } from "./repository";

function buildPrescriptionId() {
  return `rx_${Date.now()}`;
}

function normalizeSourceMetadata(input: CreatePrescriptionInput["sourceMetadata"], createdAt: string) {
  if (!input) {
    return undefined;
  }

  return {
    originatorRole: input.originatorRole,
    sourceChannel: input.sourceChannel,
    receivedAt: input.receivedAt || createdAt,
    sourceLabel: input.sourceLabel?.trim() || undefined,
    externalReferenceId: input.externalReferenceId?.trim() || undefined,
    receivedBy: input.receivedBy?.trim() || undefined,
    prescriber: input.prescriber
      ? {
          prescriberName: input.prescriber.prescriberName.trim(),
          practiceName: input.prescriber.practiceName?.trim() || undefined,
          npi: input.prescriber.npi?.trim() || undefined,
          email: input.prescriber.email?.trim().toLowerCase() || undefined,
          phone: input.prescriber.phone?.trim() || undefined,
          fax: input.prescriber.fax?.trim() || undefined,
          ehrMailbox: input.prescriber.ehrMailbox?.trim() || undefined
        }
      : undefined
  };
}

export async function createPrescription(input: CreatePrescriptionInput): Promise<PrescriptionRecord> {
  const createdAt = new Date().toISOString();
  const prescription: PrescriptionRecord = {
    id: buildPrescriptionId(),
    patientId: input.patientId,
    medicationName: input.medicationName.trim(),
    quantity: input.quantity,
    status: "received",
    createdAt,
    notes: input.notes.trim(),
    sourceMetadata: normalizeSourceMetadata(input.sourceMetadata, createdAt),
    workflowState: "pending",
    shipmentProgress: undefined,
    shipmentProgressUpdatedAt: undefined,
    deliveredAt: undefined,
    insuranceIssueSubtype: undefined,
    patientFacingAsk: undefined,
    insuranceResolution: undefined,
    insuranceResolutionNote: undefined,
    insuranceResolvedAt: undefined,
    insuranceResolvedBy: undefined,
    prescriberIssueSubtype: undefined,
    prescriberResolution: undefined,
    prescriberResolutionNote: undefined,
    prescriberResolvedAt: undefined,
    prescriberResolvedBy: undefined,
    inventoryIssueSubtype: undefined,
    inventoryResolution: undefined,
    inventoryResolutionNote: undefined,
    inventoryResolvedAt: undefined,
    inventoryResolvedBy: undefined,
    schedulingFulfillmentIssueSubtype: undefined,
    schedulingFulfillmentResolution: undefined,
    schedulingFulfillmentResolutionNote: undefined,
    schedulingFulfillmentResolvedAt: undefined,
    schedulingFulfillmentResolvedBy: undefined,
    shipmentIssueSubtype: undefined,
    shipmentResolution: undefined,
    shipmentResolutionNote: undefined,
    shipmentResolvedAt: undefined,
    shipmentResolvedBy: undefined,
    outreachResolution: undefined,
    outreachResolutionNote: undefined,
    outreachResolvedAt: undefined,
    outreachResolvedBy: undefined,
    refillRequestStatus: undefined,
    refillRequestedAt: undefined,
    refillRequestedQuantity: undefined,
    refillRequestNote: undefined,
    refillReviewedAt: undefined,
    refillReviewedBy: undefined
  };

  const prescriptions = await readPrescriptions();
  prescriptions.push(prescription);
  await writePrescriptions(prescriptions);

  return prescription;
}

export async function getPrescription(prescriptionId: string): Promise<PrescriptionRecord | null> {
  const prescriptions = await readPrescriptions();
  return prescriptions.find((prescription) => prescription.id === prescriptionId) ?? null;
}

export async function listPrescriptions(status?: PrescriptionStatus): Promise<PrescriptionRecord[]> {
  const prescriptions = await readPrescriptions();

  if (!status) {
    return prescriptions;
  }

  return prescriptions.filter((prescription) => prescription.status === status);
}

export async function updatePrescriptionStatus(
  prescriptionId: string,
  status: PrescriptionStatus,
  metadata?: {
    shipmentCarrier?: string;
    trackingNumber?: string;
    estimatedDeliveryDate?: string;
  }
): Promise<PrescriptionRecord | null> {
  const prescriptions = await readPrescriptions();
  const prescription = prescriptions.find((item) => item.id === prescriptionId);

  if (!prescription) {
    return null;
  }

  prescription.status = status;
  if (metadata) {
    prescription.shipmentCarrier = metadata.shipmentCarrier || prescription.shipmentCarrier;
    prescription.trackingNumber = metadata.trackingNumber || prescription.trackingNumber;
    prescription.estimatedDeliveryDate = metadata.estimatedDeliveryDate || prescription.estimatedDeliveryDate;
  }

  if (status === "shipped") {
    prescription.shippedAt = new Date().toISOString();
    prescription.shipmentProgress = prescription.shipmentProgress ?? "label_created";
    prescription.shipmentProgressUpdatedAt = new Date().toISOString();
  }

  await writePrescriptions(prescriptions);
  return prescription;
}

export async function updatePrescriptionShipmentProgress(
  prescriptionId: string,
  input: {
    shipmentProgress: ShipmentProgress;
    updatedAt: string;
  }
): Promise<PrescriptionRecord | null> {
  const prescriptions = await readPrescriptions();
  const prescription = prescriptions.find((item) => item.id === prescriptionId);

  if (!prescription) {
    return null;
  }

  prescription.shipmentProgress = input.shipmentProgress;
  prescription.shipmentProgressUpdatedAt = input.updatedAt;
  prescription.deliveredAt = input.shipmentProgress === "delivered" ? input.updatedAt : undefined;

  await writePrescriptions(prescriptions);
  return prescription;
}

export async function assignPrescription(
  prescriptionId: string,
  pharmacistUsername?: string
): Promise<PrescriptionRecord | null> {
  const prescriptions = await readPrescriptions();
  const prescription = prescriptions.find((item) => item.id === prescriptionId);

  if (!prescription) {
    return null;
  }

  prescription.assignedPharmacistUsername = pharmacistUsername || undefined;
  await writePrescriptions(prescriptions);
  return prescription;
}

export async function updatePrescriptionWorkflow(
  prescriptionId: string,
  input: {
    workflowState: PrescriptionWorkflowState;
    reason?: PrescriptionWorkflowReason;
    insuranceIssueSubtype?: InsuranceIssueSubtype;
    prescriberIssueSubtype?: PrescriberIssueSubtype;
    inventoryIssueSubtype?: InventoryIssueSubtype;
    schedulingFulfillmentIssueSubtype?: SchedulingFulfillmentIssueSubtype;
    shipmentIssueSubtype?: ShipmentIssueSubtype;
    note?: string;
    patientFacingAsk?: string;
    updatedBy: string;
    snoozedUntil?: string;
  }
): Promise<PrescriptionRecord | null> {
  const prescriptions = await readPrescriptions();
  const prescription = prescriptions.find((item) => item.id === prescriptionId);

  if (!prescription) {
    return null;
  }

  prescription.workflowState = input.workflowState;
  prescription.workflowStateReason = input.reason;
  prescription.workflowStateNote = input.note;
  if (Object.prototype.hasOwnProperty.call(input, "patientFacingAsk")) {
    prescription.patientFacingAsk = input.patientFacingAsk?.trim() || undefined;
  } else if (input.workflowState !== "paused" && input.workflowState !== "blocked") {
    prescription.patientFacingAsk = undefined;
  }
  prescription.workflowStateUpdatedAt = new Date().toISOString();
  prescription.workflowStateUpdatedBy = input.updatedBy;
  prescription.snoozedUntil = input.workflowState === "paused" ? input.snoozedUntil : undefined;
  prescription.insuranceIssueSubtype =
    input.reason === "insurance_issue" ? input.insuranceIssueSubtype ?? prescription.insuranceIssueSubtype : prescription.insuranceIssueSubtype;
  prescription.prescriberIssueSubtype =
    input.reason === "provider_question" ? input.prescriberIssueSubtype ?? prescription.prescriberIssueSubtype : prescription.prescriberIssueSubtype;
  prescription.inventoryIssueSubtype =
    input.reason === "inventory_shortage" ? input.inventoryIssueSubtype ?? prescription.inventoryIssueSubtype : prescription.inventoryIssueSubtype;
  prescription.schedulingFulfillmentIssueSubtype =
    input.reason === "fulfillment_delay"
      ? input.schedulingFulfillmentIssueSubtype ?? prescription.schedulingFulfillmentIssueSubtype
      : prescription.schedulingFulfillmentIssueSubtype;
  prescription.shipmentIssueSubtype =
    input.reason === "shipment_exception" ? input.shipmentIssueSubtype ?? prescription.shipmentIssueSubtype : prescription.shipmentIssueSubtype;

  if (input.reason === "patient_response") {
    prescription.outreachResolution = undefined;
    prescription.outreachResolutionNote = undefined;
    prescription.outreachResolvedAt = undefined;
    prescription.outreachResolvedBy = undefined;
  }

  await writePrescriptions(prescriptions);
  return prescription;
}

export async function updatePrescriptionInsuranceResolution(
  prescriptionId: string,
  input: {
    resolution?: InsuranceResolution;
    note?: string;
    resolvedAt?: string;
    resolvedBy?: string;
  }
): Promise<PrescriptionRecord | null> {
  const prescriptions = await readPrescriptions();
  const prescription = prescriptions.find((item) => item.id === prescriptionId);

  if (!prescription) {
    return null;
  }

  prescription.insuranceResolution = input.resolution;
  prescription.insuranceResolutionNote = input.note;
  prescription.insuranceResolvedAt = input.resolvedAt;
  prescription.insuranceResolvedBy = input.resolvedBy;

  await writePrescriptions(prescriptions);
  return prescription;
}

export async function updatePrescriptionPrescriberResolution(
  prescriptionId: string,
  input: {
    resolution?: PrescriberResolution;
    note?: string;
    resolvedAt?: string;
    resolvedBy?: string;
  }
): Promise<PrescriptionRecord | null> {
  const prescriptions = await readPrescriptions();
  const prescription = prescriptions.find((item) => item.id === prescriptionId);

  if (!prescription) {
    return null;
  }

  prescription.prescriberResolution = input.resolution;
  prescription.prescriberResolutionNote = input.note;
  prescription.prescriberResolvedAt = input.resolvedAt;
  prescription.prescriberResolvedBy = input.resolvedBy;

  await writePrescriptions(prescriptions);
  return prescription;
}

export async function updatePrescriptionInventoryResolution(
  prescriptionId: string,
  input: {
    resolution?: InventoryResolution;
    note?: string;
    resolvedAt?: string;
    resolvedBy?: string;
  }
): Promise<PrescriptionRecord | null> {
  const prescriptions = await readPrescriptions();
  const prescription = prescriptions.find((item) => item.id === prescriptionId);

  if (!prescription) {
    return null;
  }

  prescription.inventoryResolution = input.resolution;
  prescription.inventoryResolutionNote = input.note;
  prescription.inventoryResolvedAt = input.resolvedAt;
  prescription.inventoryResolvedBy = input.resolvedBy;

  await writePrescriptions(prescriptions);
  return prescription;
}

export async function updatePrescriptionOutreachResolution(
  prescriptionId: string,
  input: {
    resolution?: OutreachResolution;
    note?: string;
    resolvedAt?: string;
    resolvedBy?: string;
  }
): Promise<PrescriptionRecord | null> {
  const prescriptions = await readPrescriptions();
  const prescription = prescriptions.find((item) => item.id === prescriptionId);

  if (!prescription) {
    return null;
  }

  prescription.outreachResolution = input.resolution;
  prescription.outreachResolutionNote = input.note;
  prescription.outreachResolvedAt = input.resolvedAt;
  prescription.outreachResolvedBy = input.resolvedBy;

  await writePrescriptions(prescriptions);
  return prescription;
}

export async function updatePrescriptionSchedulingFulfillmentResolution(
  prescriptionId: string,
  input: {
    resolution?: SchedulingFulfillmentResolution;
    note?: string;
    resolvedAt?: string;
    resolvedBy?: string;
  }
): Promise<PrescriptionRecord | null> {
  const prescriptions = await readPrescriptions();
  const prescription = prescriptions.find((item) => item.id === prescriptionId);

  if (!prescription) {
    return null;
  }

  prescription.schedulingFulfillmentResolution = input.resolution;
  prescription.schedulingFulfillmentResolutionNote = input.note;
  prescription.schedulingFulfillmentResolvedAt = input.resolvedAt;
  prescription.schedulingFulfillmentResolvedBy = input.resolvedBy;

  await writePrescriptions(prescriptions);
  return prescription;
}

export async function updatePrescriptionShipmentResolution(
  prescriptionId: string,
  input: {
    resolution?: ShipmentResolution;
    note?: string;
    resolvedAt?: string;
    resolvedBy?: string;
  }
): Promise<PrescriptionRecord | null> {
  const prescriptions = await readPrescriptions();
  const prescription = prescriptions.find((item) => item.id === prescriptionId);

  if (!prescription) {
    return null;
  }

  prescription.shipmentResolution = input.resolution;
  prescription.shipmentResolutionNote = input.note;
  prescription.shipmentResolvedAt = input.resolvedAt;
  prescription.shipmentResolvedBy = input.resolvedBy;

  await writePrescriptions(prescriptions);
  return prescription;
}

export async function updatePrescriptionRefillRequest(
  prescriptionId: string,
  input: {
    status?: PrescriptionRecord["refillRequestStatus"];
    requestedAt?: string;
    requestedQuantity?: number;
    requestNote?: string;
    reviewedAt?: string;
    reviewedBy?: string;
  }
): Promise<PrescriptionRecord | null> {
  const prescriptions = await readPrescriptions();
  const prescription = prescriptions.find((item) => item.id === prescriptionId);

  if (!prescription) {
    return null;
  }

  prescription.refillRequestStatus = input.status;
  prescription.refillRequestedAt = input.requestedAt;
  prescription.refillRequestedQuantity = input.requestedQuantity;
  prescription.refillRequestNote = input.requestNote;
  prescription.refillReviewedAt = input.reviewedAt;
  prescription.refillReviewedBy = input.reviewedBy;

  await writePrescriptions(prescriptions);
  return prescription;
}

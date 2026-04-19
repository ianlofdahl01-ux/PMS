"use server";

import { redirect } from "next/navigation";
import type {
  CreateIntakeSubmissionInput,
  IntakeSubmissionResult
} from "../../../../packages/shared-contracts/src";
import { rememberPrescriptionLookup } from "../status/access";

const apiBaseUrl = (process.env.API_BASE_URL ?? "http://localhost:4000").trim();

function required(formData: FormData, field: keyof CreateIntakeSubmissionInput): string {
  const value = formData.get(field);

  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`Missing required field: ${field}`);
  }

  return value.trim();
}

function optional(formData: FormData, field: string): string | undefined {
  const value = formData.get(field);

  if (typeof value !== "string") {
    return undefined;
  }

  return value.trim() || undefined;
}

export async function submitIntake(formData: FormData) {
  const insurancePreset = optional(formData, "insurancePayerPreset");
  const insuranceOther = optional(formData, "insurancePayerName");
  const insurancePayerName =
    insurancePreset && insurancePreset !== "other"
      ? insurancePreset
      : insuranceOther;

  if (!insurancePayerName) {
    throw new Error("Choose an insurance payer or enter another plan name.");
  }

  const medicationName = required(formData, "medicationName");
  const strength = optional(formData, "medicationStrength");
  const dosageForm = optional(formData, "dosageForm");
  const quantity = Number(required(formData, "quantity"));
  const quantityUnit = optional(formData, "quantityUnit");
  const daysSupply = optional(formData, "daysSupply");
  const directions = optional(formData, "directions");
  const additionalNotes = required(formData, "prescriptionNotes");

  const medicationDisplayName = [medicationName, strength, dosageForm].filter(Boolean).join(" ");
  const noteSections = [
    "Intake medication details:",
    `- Requested quantity: ${quantity}${quantityUnit ? ` ${quantityUnit}` : ""}`,
    daysSupply ? `- Days supply: ${daysSupply}` : null,
    directions ? `- Directions: ${directions}` : null,
    `- Additional notes: ${additionalNotes}`
  ].filter(Boolean);

  const payload: CreateIntakeSubmissionInput = {
    firstName: required(formData, "firstName"),
    lastName: required(formData, "lastName"),
    email: required(formData, "email"),
    phone: required(formData, "phone"),
    dateOfBirth: required(formData, "dateOfBirth"),
    insurancePayerName,
    insuranceMemberId: required(formData, "insuranceMemberId"),
    insuranceGroupNumber:
      typeof formData.get("insuranceGroupNumber") === "string"
        ? String(formData.get("insuranceGroupNumber")).trim() || undefined
        : undefined,
    notificationPreferences: {
      emailEnabled: formData.get("emailEnabled") === "on",
      smsEnabled: formData.get("smsEnabled") === "on"
    },
    medicationName: medicationDisplayName,
    quantity,
    prescriptionNotes: noteSections.join("\n")
  };

  const response = await fetch(`${apiBaseUrl}/intake`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(payload),
    cache: "no-store"
  });

  if (!response.ok) {
    throw new Error("Unable to submit prescription intake");
  }

  const result = (await response.json()) as IntakeSubmissionResult;

  await rememberPrescriptionLookup({
    prescriptionId: result.prescription.id,
    dateOfBirth: result.patient.dateOfBirth,
    patientName: `${result.patient.firstName} ${result.patient.lastName}`,
    medicationName: result.prescription.medicationName
  });

  redirect(
    `/status?submitted=1&prescriptionId=${result.prescription.id}&patientName=${encodeURIComponent(
      `${result.patient.firstName} ${result.patient.lastName}`
    )}&medicationName=${encodeURIComponent(result.prescription.medicationName)}`
  );
}

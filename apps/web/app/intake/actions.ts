"use server";

import { redirect } from "next/navigation";
import type {
  CreateIntakeSubmissionInput,
  IntakeSubmissionResult
} from "../../../../packages/shared-contracts/src";

function required(formData: FormData, field: keyof CreateIntakeSubmissionInput): string {
  const value = formData.get(field);

  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`Missing required field: ${field}`);
  }

  return value.trim();
}

export async function submitIntake(formData: FormData) {
  const payload: CreateIntakeSubmissionInput = {
    firstName: required(formData, "firstName"),
    lastName: required(formData, "lastName"),
    email: required(formData, "email"),
    phone: required(formData, "phone"),
    dateOfBirth: required(formData, "dateOfBirth"),
    medicationName: required(formData, "medicationName"),
    quantity: Number(required(formData, "quantity")),
    prescriptionNotes: required(formData, "prescriptionNotes")
  };

  const response = await fetch(`${process.env.API_BASE_URL ?? "http://localhost:4000"}/intake`, {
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

  redirect(
    `/status?submitted=1&prescriptionId=${result.prescription.id}&patientName=${encodeURIComponent(
      `${result.patient.firstName} ${result.patient.lastName}`
    )}&medicationName=${encodeURIComponent(result.prescription.medicationName)}`
  );
}

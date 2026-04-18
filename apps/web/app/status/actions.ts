"use server";

import { redirect } from "next/navigation";
import { appConfig } from "../../../../packages/config/src";
import type { PrescriptionStatusView } from "../../../../packages/shared-contracts/src";
import { getStoredStatusAccess, rememberPrescriptionLookup } from "./access";
import {
  buildStatusErrorHref,
  buildStatusSuccessHref
} from "./feedback.mjs";

async function readActionErrorDetail(response: Response, fallback: string) {
  try {
    const payload = (await response.json()) as { error?: string; errors?: string[] };

    if (typeof payload.error === "string" && payload.error.trim()) {
      return payload.error.trim();
    }

    if (Array.isArray(payload.errors) && payload.errors.length > 0) {
      return payload.errors.join(" ");
    }
  } catch {
    // ignore JSON parse failures and fall back below
  }

  return fallback;
}

export async function lookupPrescriptionStatus(formData: FormData) {
  const prescriptionId = formData.get("prescriptionId");
  const dateOfBirth = formData.get("dateOfBirth");

  if (typeof prescriptionId !== "string" || typeof dateOfBirth !== "string") {
    redirect(
      buildStatusErrorHref("lookup_verified", "Enter both a prescription ID and date of birth.", {})
    );
  }

  const response = await fetch(`${appConfig.apiBaseUrl}/patient-prescriptions/lookup`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      prescriptionId: prescriptionId.trim(),
      dateOfBirth: dateOfBirth.trim()
    }),
    cache: "no-store"
  });

  if (!response.ok) {
    const detail = await readActionErrorDetail(
      response,
      response.status === 404
        ? `No prescription was found for ${prescriptionId.trim()}.`
        : "We could not verify that prescription. Re-enter the prescription ID and date of birth."
    );
    redirect(
      buildStatusErrorHref("lookup_verified", detail, {
        prescriptionId: prescriptionId.trim()
      })
    );
  }

  const statusView = (await response.json()) as PrescriptionStatusView;

  await rememberPrescriptionLookup({
    prescriptionId: statusView.prescription.id,
    dateOfBirth: statusView.patient.dateOfBirth,
    patientName: `${statusView.patient.firstName} ${statusView.patient.lastName}`,
    medicationName: statusView.prescription.medicationName
  });

  redirect(buildStatusSuccessHref(statusView.prescription.id, "lookup_verified"));
}

export async function reopenRecentPrescription(formData: FormData) {
  const prescriptionId = formData.get("prescriptionId");

  if (typeof prescriptionId !== "string" || !prescriptionId.trim()) {
    redirect(buildStatusErrorHref("reopened_recent", "Choose a recent prescription to reopen.", {}));
  }

  const trimmedPrescriptionId = prescriptionId.trim();
  const storedDateOfBirth = await getStoredStatusAccess(trimmedPrescriptionId);

  if (!storedDateOfBirth) {
    redirect(
      buildStatusErrorHref(
        "reopened_recent",
        "That recent prescription needs to be verified again with date of birth.",
        { prescriptionId: trimmedPrescriptionId }
      )
    );
  }

  redirect(buildStatusSuccessHref(trimmedPrescriptionId, "reopened_recent"));
}

export async function submitPatientResponse(formData: FormData) {
  const prescriptionId = formData.get("prescriptionId");
  const patientName = formData.get("patientName");
  const message = formData.get("message");
  const responseKind = formData.get("responseKind");
  const normalizedResponseKind =
    typeof responseKind === "string" &&
    (responseKind === "patient_response" ||
      responseKind === "shipment_confirmation" ||
      responseKind === "payment_follow_up")
      ? responseKind
      : "patient_response";

  if (typeof prescriptionId !== "string" || typeof message !== "string") {
    redirect(
      buildStatusErrorHref("responded", "Enter a response before sending it to the pharmacy team.", {
        responseKind: normalizedResponseKind
      })
    );
  }

  const trimmedPrescriptionId = prescriptionId.trim();
  const response = await fetch(`${appConfig.apiBaseUrl}/prescriptions/${trimmedPrescriptionId}/patient-response`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      message: message.trim()
    }),
    cache: "no-store"
  });

  if (!response.ok) {
    const detail = await readActionErrorDetail(
      response,
      "Your response could not be sent right now."
    );
    redirect(
      buildStatusErrorHref("responded", detail, {
        prescriptionId: trimmedPrescriptionId,
        patientName: typeof patientName === "string" ? patientName : undefined,
        responseKind: normalizedResponseKind
      })
    );
  }

  redirect(
    buildStatusSuccessHref(trimmedPrescriptionId, "responded", {
      patientName: typeof patientName === "string" ? patientName : undefined,
      responseKind: normalizedResponseKind
    })
  );
}

export async function submitRefillRequest(formData: FormData) {
  const prescriptionId = formData.get("prescriptionId");
  const patientName = formData.get("patientName");
  const dateOfBirth = formData.get("dateOfBirth");
  const quantity = formData.get("quantity");
  const note = formData.get("note");

  if (
    typeof prescriptionId !== "string" ||
    typeof dateOfBirth !== "string" ||
    typeof quantity !== "string" ||
    typeof note !== "string"
  ) {
    redirect(
      buildStatusErrorHref(
        "refill_requested",
        "Enter your date of birth, refill quantity, and note before submitting a refill request.",
        {}
      )
    );
  }

  const trimmedPrescriptionId = prescriptionId.trim();
  const response = await fetch(`${appConfig.apiBaseUrl}/prescriptions/${trimmedPrescriptionId}/refill-request`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      dateOfBirth: dateOfBirth.trim(),
      quantity: Number(quantity),
      note: note.trim()
    }),
    cache: "no-store"
  });

  if (!response.ok) {
    const detail = await readActionErrorDetail(
      response,
      "Your refill request could not be sent right now."
    );
    redirect(
      buildStatusErrorHref("refill_requested", detail, {
        prescriptionId: trimmedPrescriptionId,
        patientName: typeof patientName === "string" ? patientName : undefined
      })
    );
  }

  redirect(
    buildStatusSuccessHref(trimmedPrescriptionId, "refill_requested", {
      patientName: typeof patientName === "string" ? patientName : undefined
    })
  );
}

export async function updateNotificationPreferences(formData: FormData) {
  const prescriptionId = formData.get("prescriptionId");
  const patientName = formData.get("patientName");
  const dateOfBirth = formData.get("dateOfBirth");

  if (typeof prescriptionId !== "string" || typeof dateOfBirth !== "string") {
    redirect(
      buildStatusErrorHref(
        "preferences_updated",
        "Enter the required prescription details before updating notification preferences.",
        {}
      )
    );
  }

  const trimmedPrescriptionId = prescriptionId.trim();
  const response = await fetch(
    `${appConfig.apiBaseUrl}/prescriptions/${trimmedPrescriptionId}/notification-preferences`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        dateOfBirth: dateOfBirth.trim(),
        emailEnabled: formData.get("emailEnabled") === "on",
        smsEnabled: formData.get("smsEnabled") === "on"
      }),
      cache: "no-store"
    }
  );

  if (!response.ok) {
    const detail = await readActionErrorDetail(
      response,
      "Notification preferences could not be updated right now."
    );
    redirect(
      buildStatusErrorHref("preferences_updated", detail, {
        prescriptionId: trimmedPrescriptionId,
        patientName: typeof patientName === "string" ? patientName : undefined
      })
    );
  }

  redirect(
    buildStatusSuccessHref(trimmedPrescriptionId, "preferences_updated", {
      patientName: typeof patientName === "string" ? patientName : undefined
    })
  );
}

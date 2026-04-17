"use server";

import { redirect } from "next/navigation";
import { appConfig } from "../../../../packages/config/src";

export async function submitPatientResponse(formData: FormData) {
  const prescriptionId = formData.get("prescriptionId");
  const patientName = formData.get("patientName");
  const message = formData.get("message");

  if (typeof prescriptionId !== "string" || typeof message !== "string") {
    throw new Error("Missing patient response fields");
  }

  const response = await fetch(`${appConfig.apiBaseUrl}/prescriptions/${prescriptionId.trim()}/patient-response`, {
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
    const errorText = await response.text();
    throw new Error(`Unable to send patient response: ${errorText || response.status}`);
  }

  const query = new URLSearchParams({
    prescriptionId: prescriptionId.trim(),
    responded: "1"
  });

  if (typeof patientName === "string" && patientName.trim()) {
    query.set("patientName", patientName.trim());
  }

  redirect(`/status?${query.toString()}`);
}

"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { appConfig } from "../../../../packages/config/src";
import { pharmacistCookieName } from "../../../../packages/config/src/auth";
import { buildPharmacistErrorHref, buildPharmacistSuccessHref } from "./feedback.mjs";
import type {
  InsuranceIssueSubtype,
  InsuranceResolution,
  InventoryIssueSubtype,
  InventoryResolution,
  OutreachChannel,
  OutreachResolution,
  PayerOutreachChannel,
  PrescriberIssueSubtype,
  PrescriberOutreachChannel,
  PrescriberResolution,
  CarrierOutreachChannel,
  ShipmentIssueSubtype,
  ShipmentResolution,
  SchedulingFulfillmentIssueSubtype,
  SchedulingFulfillmentResolution,
  SchedulingOutreachChannel,
  SupplierOutreachChannel,
  PrescriptionStatus,
  PrescriptionWorkflowReason,
  PrescriptionWorkflowState
} from "../../../../packages/shared-contracts/src";
import type { ShipmentProgress } from "../../../../packages/shared-contracts/src";

export type UpdatePrescriptionReviewState = {
  error?: string;
};

export type UpdatePrescriptionWorkflowState = {
  error?: string;
};

async function getPharmacistToken() {
  return (await cookies()).get(pharmacistCookieName)?.value;
}

function redirectToPharmacistSuccess(
  prescriptionId: string,
  action: string,
  extraParams?: Record<string, string | undefined>
): never {
  return redirect(buildPharmacistSuccessHref(prescriptionId, action, extraParams));
}

function redirectToPharmacistError(
  action: string,
  message: string,
  extraParams?: Record<string, string | undefined>
): never {
  return redirect(buildPharmacistErrorHref(action, message, extraParams));
}

async function readPharmacistActionError(response: Response, fallbackMessage: string) {
  try {
    const payload = (await response.json()) as { error?: string; errors?: string[] };
    return payload.errors?.join(" ") || payload.error || fallbackMessage;
  } catch {
    try {
      const errorText = (await response.text()).trim();
      return errorText || fallbackMessage;
    } catch {
      return fallbackMessage;
    }
  }
}

export async function loginPharmacist(formData: FormData) {
  const username = formData.get("username");
  const password = formData.get("password");

  if (typeof username !== "string" || typeof password !== "string") {
    throw new Error("Missing pharmacist credentials");
  }

  const normalizedUsername = username.trim();
  const normalizedPassword = password.trim();

  if (!normalizedUsername || !normalizedPassword) {
    throw new Error("Username and password are required");
  }

  const response = await fetch(`${appConfig.apiBaseUrl}/auth/login`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ username: normalizedUsername, password: normalizedPassword }),
    cache: "no-store"
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Sign-in failed: ${errorText || response.status}`);
  }

  const result = (await response.json()) as { token: string };

  (await cookies()).set(pharmacistCookieName, result.token, {
    httpOnly: true,
    sameSite: "lax",
    secure: false,
    path: "/"
  });

  redirect("/pharmacist");
}

export async function logoutPharmacist() {
  (await cookies()).delete(pharmacistCookieName);
  redirect("/pharmacist");
}

export async function updatePrescriptionReviewStatus(
  _previousState: UpdatePrescriptionReviewState,
  formData: FormData
): Promise<UpdatePrescriptionReviewState> {
  const prescriptionId = formData.get("prescriptionId");
  const status = formData.get("status");
  const note = formData.get("note");
  const shipmentCarrier = formData.get("shipmentCarrier");
  const trackingNumber = formData.get("trackingNumber");
  const estimatedDeliveryDate = formData.get("estimatedDeliveryDate");
  const token = await getPharmacistToken();

  if (typeof prescriptionId !== "string" || typeof status !== "string") {
    throw new Error("Missing prescription status update fields");
  }

  if (!token) {
    return {
      error: "Missing pharmacist session"
    };
  }

  const normalizedPrescriptionId = prescriptionId.trim();
  const normalizedStatus = status.trim();
  const normalizedNote = typeof note === "string" ? note.trim() : "";
  const normalizedShipmentCarrier = typeof shipmentCarrier === "string" ? shipmentCarrier.trim() : "";
  const normalizedTrackingNumber = typeof trackingNumber === "string" ? trackingNumber.trim() : "";
  const normalizedEstimatedDeliveryDate =
    typeof estimatedDeliveryDate === "string" ? estimatedDeliveryDate.trim() : "";

  const response = await fetch(`${appConfig.apiBaseUrl}/prescriptions/${prescriptionId}/status`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({
      status: normalizedStatus as PrescriptionStatus,
      note: normalizedNote || undefined,
      shipmentCarrier: normalizedShipmentCarrier || undefined,
      trackingNumber: normalizedTrackingNumber || undefined,
      estimatedDeliveryDate: normalizedEstimatedDeliveryDate || undefined
    }),
    cache: "no-store"
  });

  if (!response.ok) {
    let message = "Unable to update prescription status";

    try {
      const payload = (await response.json()) as { error?: string; errors?: string[] };
      message = payload.errors?.join(" ") || payload.error || message;
    } catch {
      // Fall back to the default message if the response is not JSON.
    }

    return {
      error: message
    };
  }

  revalidatePath("/pharmacist");
  redirectToPharmacistSuccess(normalizedPrescriptionId, "status_updated", {
    status: normalizedStatus
  });
}

export async function updatePrescriptionWorkflow(
  _previousState: UpdatePrescriptionWorkflowState,
  formData: FormData
): Promise<UpdatePrescriptionWorkflowState> {
  const prescriptionId = formData.get("prescriptionId");
  const workflowState = formData.get("workflowState");
  const reason = formData.get("reason");
  const note = formData.get("note");
  const patientFacingAsk = formData.get("patientFacingAsk");
  const snoozedUntil = formData.get("snoozedUntil");
  const token = await getPharmacistToken();

  if (typeof prescriptionId !== "string" || typeof workflowState !== "string") {
    throw new Error("Missing prescription workflow update fields");
  }

  if (!token) {
    return { error: "Missing pharmacist session" };
  }

  const normalizedPrescriptionId = prescriptionId.trim();
  const normalizedWorkflowState = workflowState.trim();
  const normalizedReason = typeof reason === "string" ? reason.trim() : "";
  const normalizedNote = typeof note === "string" ? note.trim() : "";
  const normalizedSnoozedUntil = typeof snoozedUntil === "string" ? snoozedUntil.trim() : "";

  const response = await fetch(`${appConfig.apiBaseUrl}/prescriptions/${normalizedPrescriptionId}/workflow-state`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({
      workflowState: normalizedWorkflowState as PrescriptionWorkflowState,
      reason: (normalizedReason || undefined) as PrescriptionWorkflowReason | undefined,
      insuranceIssueSubtype:
        (typeof formData.get("insuranceIssueSubtype") === "string"
          ? (formData.get("insuranceIssueSubtype") as string).trim() || undefined
          : undefined) as InsuranceIssueSubtype | undefined,
      prescriberIssueSubtype:
        (typeof formData.get("prescriberIssueSubtype") === "string"
          ? (formData.get("prescriberIssueSubtype") as string).trim() || undefined
          : undefined) as PrescriberIssueSubtype | undefined,
      inventoryIssueSubtype:
        (typeof formData.get("inventoryIssueSubtype") === "string"
          ? (formData.get("inventoryIssueSubtype") as string).trim() || undefined
          : undefined) as InventoryIssueSubtype | undefined,
      schedulingFulfillmentIssueSubtype:
        (typeof formData.get("schedulingFulfillmentIssueSubtype") === "string"
          ? (formData.get("schedulingFulfillmentIssueSubtype") as string).trim() || undefined
          : undefined) as SchedulingFulfillmentIssueSubtype | undefined,
      shipmentIssueSubtype:
        (typeof formData.get("shipmentIssueSubtype") === "string"
          ? (formData.get("shipmentIssueSubtype") as string).trim() || undefined
          : undefined) as ShipmentIssueSubtype | undefined,
      note: normalizedNote || undefined,
      patientFacingAsk: typeof patientFacingAsk === "string" ? patientFacingAsk.trim() || undefined : undefined,
      snoozedUntil: normalizedSnoozedUntil || undefined
    }),
    cache: "no-store"
  });

  if (!response.ok) {
    let message = "Unable to update prescription workflow";

    try {
      const payload = (await response.json()) as { error?: string; errors?: string[] };
      message = payload.errors?.join(" ") || payload.error || message;
    } catch {
      // Fall back to the default message if the response is not JSON.
    }

    return { error: message };
  }

  revalidatePath("/pharmacist");
  redirectToPharmacistSuccess(normalizedPrescriptionId, "workflow_updated");
}

export async function assignPrescriptionToMe(formData: FormData) {
  const prescriptionId = formData.get("prescriptionId");
  const reassignmentNote = formData.get("reassignmentNote");
  const token = await getPharmacistToken();

  if (typeof prescriptionId !== "string") {
    return redirectToPharmacistError("assigned_to_me", "Prescription assignment details were missing.");
  }

  if (!token) {
    return redirectToPharmacistError("assigned_to_me", "Your pharmacist session expired. Sign in and try again.", {
      prescriptionId: prescriptionId.trim()
    });
  }

  const meResponse = await fetch(`${appConfig.apiBaseUrl}/me`, {
    headers: {
      Authorization: `Bearer ${token}`
    },
    cache: "no-store"
  });

  if (!meResponse.ok) {
    return redirectToPharmacistError(
      "assigned_to_me",
      await readPharmacistActionError(meResponse, "Unable to load your pharmacist profile."),
      { prescriptionId: prescriptionId.trim() }
    );
  }

  const me = (await meResponse.json()) as { username: string };

  const response = await fetch(`${appConfig.apiBaseUrl}/prescriptions/${prescriptionId.trim()}/assignment`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({
      assignedPharmacistUsername: me.username,
      note: typeof reassignmentNote === "string" ? reassignmentNote.trim() || undefined : undefined
    }),
    cache: "no-store"
  });

  if (!response.ok) {
    return redirectToPharmacistError(
      "assigned_to_me",
      await readPharmacistActionError(response, "Unable to assign this prescription."),
      { prescriptionId: prescriptionId.trim() }
    );
  }

  revalidatePath("/pharmacist");
  redirectToPharmacistSuccess(prescriptionId.trim(), "assigned_to_me");
}

export async function unassignPrescription(formData: FormData) {
  const prescriptionId = formData.get("prescriptionId");
  const token = await getPharmacistToken();

  if (typeof prescriptionId !== "string") {
    return redirectToPharmacistError("unassigned", "Prescription release details were missing.");
  }

  if (!token) {
    return redirectToPharmacistError("unassigned", "Your pharmacist session expired. Sign in and try again.", {
      prescriptionId: prescriptionId.trim()
    });
  }

  const response = await fetch(`${appConfig.apiBaseUrl}/prescriptions/${prescriptionId.trim()}/assignment`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({
      assignedPharmacistUsername: null
    }),
    cache: "no-store"
  });

  if (!response.ok) {
    return redirectToPharmacistError(
      "unassigned",
      await readPharmacistActionError(response, "Unable to release this prescription back to the team queue."),
      { prescriptionId: prescriptionId.trim() }
    );
  }

  revalidatePath("/pharmacist");
  redirectToPharmacistSuccess(prescriptionId.trim(), "unassigned");
}

export async function claimNextUnassigned() {
  const token = await getPharmacistToken();

  if (!token) {
    return redirectToPharmacistError("claimed_next", "Your pharmacist session expired. Sign in and try again.");
  }

  const [meResponse, queueResponse] = await Promise.all([
    fetch(`${appConfig.apiBaseUrl}/me`, {
      headers: {
        Authorization: `Bearer ${token}`
      },
      cache: "no-store"
    }),
    fetch(`${appConfig.apiBaseUrl}/pharmacist/queue`, {
      headers: {
        Authorization: `Bearer ${token}`
      },
      cache: "no-store"
    })
  ]);

  if (!meResponse.ok || !queueResponse.ok) {
    const message = !meResponse.ok
      ? await readPharmacistActionError(meResponse, "Unable to load your pharmacist profile.")
      : await readPharmacistActionError(queueResponse, "Unable to load the pharmacist queue.");
    return redirectToPharmacistError("claimed_next", message);
  }

  const me = (await meResponse.json()) as { username: string };
  const queue = (await queueResponse.json()) as Array<{
    prescription: {
      id: string;
      createdAt: string;
      assignedPharmacistUsername?: string;
      status: string;
    };
    worklist: {
      priorityScore: number;
      dueAt?: string;
    };
  }>;

  const nextUnassigned = queue
    .filter((item) => !item.prescription.assignedPharmacistUsername && item.prescription.status !== "shipped")
    .sort((left, right) => {
      if (right.worklist.priorityScore !== left.worklist.priorityScore) {
        return right.worklist.priorityScore - left.worklist.priorityScore;
      }

      const leftDueAt = left.worklist.dueAt ? Date.parse(left.worklist.dueAt) : Number.MAX_SAFE_INTEGER;
      const rightDueAt = right.worklist.dueAt ? Date.parse(right.worklist.dueAt) : Number.MAX_SAFE_INTEGER;

      if (leftDueAt !== rightDueAt) {
        return leftDueAt - rightDueAt;
      }

      return Date.parse(left.prescription.createdAt) - Date.parse(right.prescription.createdAt);
    })[0];

  if (!nextUnassigned) {
    return redirectToPharmacistError("claimed_next", "No unassigned prescriptions are available right now.");
  }

  const response = await fetch(`${appConfig.apiBaseUrl}/prescriptions/${nextUnassigned.prescription.id}/assignment`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({
      assignedPharmacistUsername: me.username
    }),
    cache: "no-store"
  });

  if (!response.ok) {
    return redirectToPharmacistError(
      "claimed_next",
      await readPharmacistActionError(response, "Unable to claim the next unassigned prescription."),
      { prescriptionId: nextUnassigned.prescription.id }
    );
  }

  revalidatePath("/pharmacist");
  redirectToPharmacistSuccess(nextUnassigned.prescription.id, "claimed_next", {
    ownerView: "mine"
  });
}

export async function acknowledgePrescriptionHandoff(formData: FormData) {
  const prescriptionId = formData.get("prescriptionId");
  const token = await getPharmacistToken();

  if (typeof prescriptionId !== "string") {
    return redirectToPharmacistError("handoff_acknowledged", "Handoff acknowledgment details were missing.");
  }

  if (!token) {
    return redirectToPharmacistError(
      "handoff_acknowledged",
      "Your pharmacist session expired. Sign in and try again.",
      { prescriptionId: prescriptionId.trim() }
    );
  }

  const response = await fetch(
    `${appConfig.apiBaseUrl}/prescriptions/${prescriptionId.trim()}/handoff-acknowledgement`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`
      },
      cache: "no-store"
    }
  );

  if (!response.ok) {
    return redirectToPharmacistError(
      "handoff_acknowledged",
      await readPharmacistActionError(response, "Unable to acknowledge this handoff."),
      { prescriptionId: prescriptionId.trim() }
    );
  }

  revalidatePath("/pharmacist");
  redirectToPharmacistSuccess(prescriptionId.trim(), "handoff_acknowledged");
}

export async function openOperationalAlert(formData: FormData) {
  const notificationId = formData.get("notificationId");
  const prescriptionId = formData.get("prescriptionId");
  const sourceEventType = formData.get("sourceEventType");
  const token = await getPharmacistToken();

  if (typeof notificationId !== "string") {
    return redirectToPharmacistError("open_operational_alert", "Alert details were missing.");
  }

  if (!token) {
    return redirectToPharmacistError("open_operational_alert", "Your pharmacist session expired. Sign in and try again.");
  }

  const response = await fetch(`${appConfig.apiBaseUrl}/notifications/${notificationId.trim()}/read`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`
    },
    cache: "no-store"
  });

  if (!response.ok) {
    return redirectToPharmacistError(
      "open_operational_alert",
      await readPharmacistActionError(response, "Unable to open this alert right now."),
      typeof prescriptionId === "string" && prescriptionId.trim()
        ? { prescriptionId: prescriptionId.trim() }
        : undefined
    );
  }

  const normalizedPrescriptionId = typeof prescriptionId === "string" ? prescriptionId.trim() : "";
  const normalizedSourceEventType = typeof sourceEventType === "string" ? sourceEventType.trim() : "";
  const query = normalizedPrescriptionId
    ? normalizedSourceEventType === "prescription.patient_responded"
      ? `?worklistView=patient_replies&ownerView=mine&historyTarget=${encodeURIComponent(normalizedPrescriptionId)}&prescriptionId=${encodeURIComponent(normalizedPrescriptionId)}`
      : `?handoffView=needs_ack&ownerView=mine&historyTarget=${encodeURIComponent(normalizedPrescriptionId)}&prescriptionId=${encodeURIComponent(normalizedPrescriptionId)}`
    : normalizedSourceEventType === "prescription.patient_responded"
      ? "?worklistView=patient_replies&ownerView=mine"
      : "?handoffView=needs_ack&ownerView=mine";

  revalidatePath("/pharmacist");
  redirect(`/pharmacist${query}`);
}

export async function dismissInternalAlert(formData: FormData) {
  const notificationId = formData.get("notificationId");
  const token = await getPharmacistToken();

  if (typeof notificationId !== "string") {
    return redirectToPharmacistError("dismiss_operational_alert", "Alert details were missing.");
  }

  if (!token) {
    return redirectToPharmacistError("dismiss_operational_alert", "Your pharmacist session expired. Sign in and try again.");
  }

  const response = await fetch(`${appConfig.apiBaseUrl}/notifications/${notificationId.trim()}/dismiss`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`
    },
    cache: "no-store"
  });

  if (!response.ok) {
    return redirectToPharmacistError(
      "dismiss_operational_alert",
      await readPharmacistActionError(response, "Unable to dismiss this alert right now.")
    );
  }

  revalidatePath("/pharmacist");
  redirect("/pharmacist");
}

export async function reviewRefillRequestAction(formData: FormData) {
  const prescriptionId = formData.get("prescriptionId");
  const token = await getPharmacistToken();

  if (typeof prescriptionId !== "string") {
    return redirectToPharmacistError("refill_reviewed", "Refill review details were missing.");
  }

  if (!token) {
    return redirectToPharmacistError("refill_reviewed", "Your pharmacist session expired. Sign in and try again.", {
      prescriptionId: prescriptionId.trim()
    });
  }

  const response = await fetch(`${appConfig.apiBaseUrl}/prescriptions/${prescriptionId.trim()}/refill-request/review`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`
    },
    cache: "no-store"
  });

  if (!response.ok) {
    return redirectToPharmacistError(
      "refill_reviewed",
      await readPharmacistActionError(response, "Unable to mark this refill request as reviewed."),
      { prescriptionId: prescriptionId.trim() }
    );
  }

  revalidatePath("/pharmacist");
  redirectToPharmacistSuccess(prescriptionId.trim(), "refill_reviewed");
}

export async function updateShipmentProgressAction(formData: FormData) {
  const prescriptionId = formData.get("prescriptionId");
  const shipmentProgress = formData.get("shipmentProgress");
  const note = formData.get("note");
  const token = await getPharmacistToken();

  if (typeof prescriptionId !== "string" || typeof shipmentProgress !== "string") {
    return redirectToPharmacistError("shipment_progress_updated", "Shipment progress details were missing.");
  }

  if (!token) {
    return redirectToPharmacistError(
      "shipment_progress_updated",
      "Your pharmacist session expired. Sign in and try again.",
      { prescriptionId: prescriptionId.trim() }
    );
  }

  const response = await fetch(`${appConfig.apiBaseUrl}/prescriptions/${prescriptionId.trim()}/shipment-progress`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({
      shipmentProgress: shipmentProgress.trim() as ShipmentProgress,
      note: typeof note === "string" ? note.trim() || undefined : undefined
    }),
    cache: "no-store"
  });

  if (!response.ok) {
    return redirectToPharmacistError(
      "shipment_progress_updated",
      await readPharmacistActionError(response, "Unable to update shipment progress."),
      { prescriptionId: prescriptionId.trim() }
    );
  }

  revalidatePath("/pharmacist");
  redirectToPharmacistSuccess(prescriptionId.trim(), "shipment_progress_updated");
}

export async function logOutreachAttemptAction(formData: FormData) {
  const prescriptionId = formData.get("prescriptionId");
  const channel = formData.get("channel");
  const note = formData.get("note");
  const token = await getPharmacistToken();

  if (typeof prescriptionId !== "string" || typeof channel !== "string") {
    return redirectToPharmacistError("outreach_logged", "Patient outreach details were missing.");
  }

  if (!token) {
    return redirectToPharmacistError("outreach_logged", "Your pharmacist session expired. Sign in and try again.", {
      prescriptionId: prescriptionId.trim()
    });
  }

  const response = await fetch(`${appConfig.apiBaseUrl}/prescriptions/${prescriptionId.trim()}/outreach`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({
      channel: channel.trim() as OutreachChannel,
      note: typeof note === "string" ? note.trim() : ""
    }),
    cache: "no-store"
  });

  if (!response.ok) {
    return redirectToPharmacistError(
      "outreach_logged",
      await readPharmacistActionError(response, "Unable to log this patient outreach attempt."),
      { prescriptionId: prescriptionId.trim() }
    );
  }

  revalidatePath("/pharmacist");
  redirectToPharmacistSuccess(prescriptionId.trim(), "outreach_logged");
}

export async function logPayerOutreachAttemptAction(formData: FormData) {
  const prescriptionId = formData.get("prescriptionId");
  const channel = formData.get("channel");
  const note = formData.get("note");
  const insuranceIssueSubtype = formData.get("insuranceIssueSubtype");
  const token = await getPharmacistToken();

  if (typeof prescriptionId !== "string" || typeof channel !== "string") {
    return redirectToPharmacistError("payer_outreach_logged", "Payer outreach details were missing.");
  }

  if (!token) {
    return redirectToPharmacistError("payer_outreach_logged", "Your pharmacist session expired. Sign in and try again.", {
      prescriptionId: prescriptionId.trim()
    });
  }

  const response = await fetch(`${appConfig.apiBaseUrl}/prescriptions/${prescriptionId.trim()}/payer-outreach`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({
      channel: channel.trim() as PayerOutreachChannel,
      insuranceIssueSubtype:
        typeof insuranceIssueSubtype === "string"
          ? (insuranceIssueSubtype.trim() || undefined) as InsuranceIssueSubtype | undefined
          : undefined,
      note: typeof note === "string" ? note.trim() : ""
    }),
    cache: "no-store"
  });

  if (!response.ok) {
    return redirectToPharmacistError(
      "payer_outreach_logged",
      await readPharmacistActionError(response, "Unable to log this payer outreach attempt."),
      { prescriptionId: prescriptionId.trim() }
    );
  }

  revalidatePath("/pharmacist");
  redirectToPharmacistSuccess(prescriptionId.trim(), "payer_outreach_logged");
}

export async function resolveInsuranceAction(formData: FormData) {
  const prescriptionId = formData.get("prescriptionId");
  const resolution = formData.get("resolution");
  const channel = formData.get("channel");
  const note = formData.get("note");
  const patientFacingAsk = formData.get("patientFacingAsk");
  const insuranceIssueSubtype = formData.get("insuranceIssueSubtype");
  const token = await getPharmacistToken();

  if (typeof prescriptionId !== "string" || typeof resolution !== "string") {
    return redirectToPharmacistError("insurance_resolved", "Insurance resolution details were missing.");
  }

  if (!token) {
    return redirectToPharmacistError("insurance_resolved", "Your pharmacist session expired. Sign in and try again.", {
      prescriptionId: prescriptionId.trim()
    });
  }

  const response = await fetch(`${appConfig.apiBaseUrl}/prescriptions/${prescriptionId.trim()}/insurance-resolution`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({
      resolution: resolution.trim() as InsuranceResolution,
      channel:
        typeof channel === "string" ? (channel.trim() || undefined) as PayerOutreachChannel | undefined : undefined,
      insuranceIssueSubtype:
        typeof insuranceIssueSubtype === "string"
          ? (insuranceIssueSubtype.trim() || undefined) as InsuranceIssueSubtype | undefined
          : undefined,
      note: typeof note === "string" ? note.trim() : "",
      patientFacingAsk: typeof patientFacingAsk === "string" ? patientFacingAsk.trim() : ""
    }),
    cache: "no-store"
  });

  if (!response.ok) {
    return redirectToPharmacistError(
      "insurance_resolved",
      await readPharmacistActionError(response, "Unable to resolve this insurance workflow."),
      { prescriptionId: prescriptionId.trim() }
    );
  }

  revalidatePath("/pharmacist");
  redirectToPharmacistSuccess(prescriptionId.trim(), "insurance_resolved");
}

export async function logPrescriberOutreachAttemptAction(formData: FormData) {
  const prescriptionId = formData.get("prescriptionId");
  const channel = formData.get("channel");
  const note = formData.get("note");
  const prescriberIssueSubtype = formData.get("prescriberIssueSubtype");
  const token = await getPharmacistToken();

  if (typeof prescriptionId !== "string" || typeof channel !== "string") {
    return redirectToPharmacistError("prescriber_outreach_logged", "Prescriber outreach details were missing.");
  }

  if (!token) {
    return redirectToPharmacistError(
      "prescriber_outreach_logged",
      "Your pharmacist session expired. Sign in and try again.",
      { prescriptionId: prescriptionId.trim() }
    );
  }

  const response = await fetch(`${appConfig.apiBaseUrl}/prescriptions/${prescriptionId.trim()}/prescriber-outreach`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({
      channel: channel.trim() as PrescriberOutreachChannel,
      prescriberIssueSubtype:
        typeof prescriberIssueSubtype === "string"
          ? (prescriberIssueSubtype.trim() || undefined) as PrescriberIssueSubtype | undefined
          : undefined,
      note: typeof note === "string" ? note.trim() : ""
    }),
    cache: "no-store"
  });

  if (!response.ok) {
    return redirectToPharmacistError(
      "prescriber_outreach_logged",
      await readPharmacistActionError(response, "Unable to log this prescriber outreach attempt."),
      { prescriptionId: prescriptionId.trim() }
    );
  }

  revalidatePath("/pharmacist");
  redirectToPharmacistSuccess(prescriptionId.trim(), "prescriber_outreach_logged");
}

export async function resolvePrescriberAction(formData: FormData) {
  const prescriptionId = formData.get("prescriptionId");
  const resolution = formData.get("resolution");
  const channel = formData.get("channel");
  const note = formData.get("note");
  const patientFacingAsk = formData.get("patientFacingAsk");
  const prescriberIssueSubtype = formData.get("prescriberIssueSubtype");
  const token = await getPharmacistToken();

  if (typeof prescriptionId !== "string" || typeof resolution !== "string") {
    return redirectToPharmacistError("prescriber_resolved", "Prescriber resolution details were missing.");
  }

  if (!token) {
    return redirectToPharmacistError("prescriber_resolved", "Your pharmacist session expired. Sign in and try again.", {
      prescriptionId: prescriptionId.trim()
    });
  }

  const response = await fetch(`${appConfig.apiBaseUrl}/prescriptions/${prescriptionId.trim()}/prescriber-resolution`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({
      resolution: resolution.trim() as PrescriberResolution,
      channel:
        typeof channel === "string"
          ? (channel.trim() || undefined) as PrescriberOutreachChannel | undefined
          : undefined,
      prescriberIssueSubtype:
        typeof prescriberIssueSubtype === "string"
          ? (prescriberIssueSubtype.trim() || undefined) as PrescriberIssueSubtype | undefined
          : undefined,
      note: typeof note === "string" ? note.trim() : "",
      patientFacingAsk: typeof patientFacingAsk === "string" ? patientFacingAsk.trim() : ""
    }),
    cache: "no-store"
  });

  if (!response.ok) {
    return redirectToPharmacistError(
      "prescriber_resolved",
      await readPharmacistActionError(response, "Unable to resolve this prescriber workflow."),
      { prescriptionId: prescriptionId.trim() }
    );
  }

  revalidatePath("/pharmacist");
  redirectToPharmacistSuccess(prescriptionId.trim(), "prescriber_resolved");
}

export async function reviewProviderReplyAction(formData: FormData) {
  const prescriptionId = formData.get("prescriptionId");
  const providerReplyMessage = formData.get("providerReplyMessage");
  const prescriberIssueSubtype = formData.get("prescriberIssueSubtype");
  const token = await getPharmacistToken();

  if (typeof prescriptionId !== "string") {
    return redirectToPharmacistError("provider_reply_reviewed", "Provider reply details were missing.");
  }

  if (!token) {
    return redirectToPharmacistError(
      "provider_reply_reviewed",
      "Your pharmacist session expired. Sign in and try again.",
      { prescriptionId: prescriptionId.trim() }
    );
  }

  const normalizedMessage = typeof providerReplyMessage === "string" ? providerReplyMessage.trim() : "";
  const note = normalizedMessage
    ? `Reviewed provider secure update: ${normalizedMessage}`
    : "Reviewed provider secure update and resumed pharmacist review.";

  const response = await fetch(`${appConfig.apiBaseUrl}/prescriptions/${prescriptionId.trim()}/prescriber-resolution`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({
      resolution: "clarification_received" as PrescriberResolution,
      prescriberIssueSubtype:
        typeof prescriberIssueSubtype === "string"
          ? (prescriberIssueSubtype.trim() || undefined) as PrescriberIssueSubtype | undefined
          : undefined,
      note
    }),
    cache: "no-store"
  });

  if (!response.ok) {
    return redirectToPharmacistError(
      "provider_reply_reviewed",
      await readPharmacistActionError(response, "Unable to mark this provider reply as reviewed."),
      { prescriptionId: prescriptionId.trim() }
    );
  }

  revalidatePath("/pharmacist");
  redirectToPharmacistSuccess(prescriptionId.trim(), "provider_reply_reviewed");
}

export async function logSupplierOutreachAttemptAction(formData: FormData) {
  const prescriptionId = formData.get("prescriptionId");
  const channel = formData.get("channel");
  const note = formData.get("note");
  const inventoryIssueSubtype = formData.get("inventoryIssueSubtype");
  const token = await getPharmacistToken();

  if (typeof prescriptionId !== "string" || typeof channel !== "string") {
    return redirectToPharmacistError("supplier_outreach_logged", "Supplier outreach details were missing.");
  }

  if (!token) {
    return redirectToPharmacistError("supplier_outreach_logged", "Your pharmacist session expired. Sign in and try again.", {
      prescriptionId: prescriptionId.trim()
    });
  }

  const response = await fetch(`${appConfig.apiBaseUrl}/prescriptions/${prescriptionId.trim()}/supplier-outreach`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({
      channel: channel.trim() as SupplierOutreachChannel,
      inventoryIssueSubtype:
        typeof inventoryIssueSubtype === "string"
          ? (inventoryIssueSubtype.trim() || undefined) as InventoryIssueSubtype | undefined
          : undefined,
      note: typeof note === "string" ? note.trim() : ""
    }),
    cache: "no-store"
  });

  if (!response.ok) {
    return redirectToPharmacistError(
      "supplier_outreach_logged",
      await readPharmacistActionError(response, "Unable to log this supplier outreach attempt."),
      { prescriptionId: prescriptionId.trim() }
    );
  }

  revalidatePath("/pharmacist");
  redirectToPharmacistSuccess(prescriptionId.trim(), "supplier_outreach_logged");
}

export async function resolveInventoryAction(formData: FormData) {
  const prescriptionId = formData.get("prescriptionId");
  const resolution = formData.get("resolution");
  const channel = formData.get("channel");
  const note = formData.get("note");
  const patientFacingAsk = formData.get("patientFacingAsk");
  const inventoryIssueSubtype = formData.get("inventoryIssueSubtype");
  const token = await getPharmacistToken();

  if (typeof prescriptionId !== "string" || typeof resolution !== "string") {
    return redirectToPharmacistError("inventory_resolved", "Inventory resolution details were missing.");
  }

  if (!token) {
    return redirectToPharmacistError("inventory_resolved", "Your pharmacist session expired. Sign in and try again.", {
      prescriptionId: prescriptionId.trim()
    });
  }

  const response = await fetch(`${appConfig.apiBaseUrl}/prescriptions/${prescriptionId.trim()}/inventory-resolution`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({
      resolution: resolution.trim() as InventoryResolution,
      channel:
        typeof channel === "string" ? (channel.trim() || undefined) as SupplierOutreachChannel | undefined : undefined,
      inventoryIssueSubtype:
        typeof inventoryIssueSubtype === "string"
          ? (inventoryIssueSubtype.trim() || undefined) as InventoryIssueSubtype | undefined
          : undefined,
      note: typeof note === "string" ? note.trim() : "",
      patientFacingAsk: typeof patientFacingAsk === "string" ? patientFacingAsk.trim() : ""
    }),
    cache: "no-store"
  });

  if (!response.ok) {
    return redirectToPharmacistError(
      "inventory_resolved",
      await readPharmacistActionError(response, "Unable to resolve this inventory workflow."),
      { prescriptionId: prescriptionId.trim() }
    );
  }

  revalidatePath("/pharmacist");
  redirectToPharmacistSuccess(prescriptionId.trim(), "inventory_resolved");
}

export async function logSchedulingOutreachAttemptAction(formData: FormData) {
  const prescriptionId = formData.get("prescriptionId");
  const channel = formData.get("channel");
  const note = formData.get("note");
  const schedulingFulfillmentIssueSubtype = formData.get("schedulingFulfillmentIssueSubtype");
  const token = await getPharmacistToken();

  if (typeof prescriptionId !== "string" || typeof channel !== "string") {
    return redirectToPharmacistError("scheduling_outreach_logged", "Scheduling outreach details were missing.");
  }

  if (!token) {
    return redirectToPharmacistError(
      "scheduling_outreach_logged",
      "Your pharmacist session expired. Sign in and try again.",
      { prescriptionId: prescriptionId.trim() }
    );
  }

  const response = await fetch(`${appConfig.apiBaseUrl}/prescriptions/${prescriptionId.trim()}/scheduling-outreach`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({
      channel: channel.trim() as SchedulingOutreachChannel,
      schedulingFulfillmentIssueSubtype:
        typeof schedulingFulfillmentIssueSubtype === "string"
          ? (schedulingFulfillmentIssueSubtype.trim() || undefined) as SchedulingFulfillmentIssueSubtype | undefined
          : undefined,
      note: typeof note === "string" ? note.trim() : ""
    }),
    cache: "no-store"
  });

  if (!response.ok) {
    return redirectToPharmacistError(
      "scheduling_outreach_logged",
      await readPharmacistActionError(response, "Unable to log this scheduling outreach attempt."),
      { prescriptionId: prescriptionId.trim() }
    );
  }

  revalidatePath("/pharmacist");
  redirectToPharmacistSuccess(prescriptionId.trim(), "scheduling_outreach_logged");
}

export async function resolveSchedulingFulfillmentAction(formData: FormData) {
  const prescriptionId = formData.get("prescriptionId");
  const resolution = formData.get("resolution");
  const channel = formData.get("channel");
  const note = formData.get("note");
  const patientFacingAsk = formData.get("patientFacingAsk");
  const schedulingFulfillmentIssueSubtype = formData.get("schedulingFulfillmentIssueSubtype");
  const token = await getPharmacistToken();

  if (typeof prescriptionId !== "string" || typeof resolution !== "string") {
    return redirectToPharmacistError("scheduling_resolved", "Scheduling resolution details were missing.");
  }

  if (!token) {
    return redirectToPharmacistError("scheduling_resolved", "Your pharmacist session expired. Sign in and try again.", {
      prescriptionId: prescriptionId.trim()
    });
  }

  const response = await fetch(`${appConfig.apiBaseUrl}/prescriptions/${prescriptionId.trim()}/scheduling-resolution`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({
      resolution: resolution.trim() as SchedulingFulfillmentResolution,
      channel:
        typeof channel === "string" ? (channel.trim() || undefined) as SchedulingOutreachChannel | undefined : undefined,
      schedulingFulfillmentIssueSubtype:
        typeof schedulingFulfillmentIssueSubtype === "string"
          ? (schedulingFulfillmentIssueSubtype.trim() || undefined) as SchedulingFulfillmentIssueSubtype | undefined
          : undefined,
      note: typeof note === "string" ? note.trim() : "",
      patientFacingAsk: typeof patientFacingAsk === "string" ? patientFacingAsk.trim() : ""
    }),
    cache: "no-store"
  });

  if (!response.ok) {
    return redirectToPharmacistError(
      "scheduling_resolved",
      await readPharmacistActionError(response, "Unable to resolve this scheduling workflow."),
      { prescriptionId: prescriptionId.trim() }
    );
  }

  revalidatePath("/pharmacist");
  redirectToPharmacistSuccess(prescriptionId.trim(), "scheduling_resolved");
}

export async function logCarrierOutreachAttemptAction(formData: FormData) {
  const prescriptionId = formData.get("prescriptionId");
  const channel = formData.get("channel");
  const note = formData.get("note");
  const shipmentIssueSubtype = formData.get("shipmentIssueSubtype");
  const token = await getPharmacistToken();

  if (typeof prescriptionId !== "string" || typeof channel !== "string") {
    return redirectToPharmacistError("carrier_outreach_logged", "Carrier outreach details were missing.");
  }

  if (!token) {
    return redirectToPharmacistError("carrier_outreach_logged", "Your pharmacist session expired. Sign in and try again.", {
      prescriptionId: prescriptionId.trim()
    });
  }

  const response = await fetch(`${appConfig.apiBaseUrl}/prescriptions/${prescriptionId.trim()}/carrier-outreach`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({
      channel: channel.trim() as CarrierOutreachChannel,
      shipmentIssueSubtype:
        typeof shipmentIssueSubtype === "string"
          ? (shipmentIssueSubtype.trim() || undefined) as ShipmentIssueSubtype | undefined
          : undefined,
      note: typeof note === "string" ? note.trim() : ""
    }),
    cache: "no-store"
  });

  if (!response.ok) {
    return redirectToPharmacistError(
      "carrier_outreach_logged",
      await readPharmacistActionError(response, "Unable to log this carrier outreach attempt."),
      { prescriptionId: prescriptionId.trim() }
    );
  }

  revalidatePath("/pharmacist");
  redirectToPharmacistSuccess(prescriptionId.trim(), "carrier_outreach_logged");
}

export async function resolveShipmentAction(formData: FormData) {
  const prescriptionId = formData.get("prescriptionId");
  const resolution = formData.get("resolution");
  const channel = formData.get("channel");
  const note = formData.get("note");
  const patientFacingAsk = formData.get("patientFacingAsk");
  const shipmentIssueSubtype = formData.get("shipmentIssueSubtype");
  const token = await getPharmacistToken();

  if (typeof prescriptionId !== "string" || typeof resolution !== "string") {
    return redirectToPharmacistError("shipment_resolved", "Shipment resolution details were missing.");
  }

  if (!token) {
    return redirectToPharmacistError("shipment_resolved", "Your pharmacist session expired. Sign in and try again.", {
      prescriptionId: prescriptionId.trim()
    });
  }

  const response = await fetch(`${appConfig.apiBaseUrl}/prescriptions/${prescriptionId.trim()}/shipment-resolution`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({
      resolution: resolution.trim() as ShipmentResolution,
      channel:
        typeof channel === "string" ? (channel.trim() || undefined) as CarrierOutreachChannel | undefined : undefined,
      shipmentIssueSubtype:
        typeof shipmentIssueSubtype === "string"
          ? (shipmentIssueSubtype.trim() || undefined) as ShipmentIssueSubtype | undefined
          : undefined,
      note: typeof note === "string" ? note.trim() : "",
      patientFacingAsk: typeof patientFacingAsk === "string" ? patientFacingAsk.trim() : ""
    }),
    cache: "no-store"
  });

  if (!response.ok) {
    return redirectToPharmacistError(
      "shipment_resolved",
      await readPharmacistActionError(response, "Unable to resolve this shipment workflow."),
      { prescriptionId: prescriptionId.trim() }
    );
  }

  revalidatePath("/pharmacist");
  redirectToPharmacistSuccess(prescriptionId.trim(), "shipment_resolved");
}

export async function resolveOutreachAction(formData: FormData) {
  const prescriptionId = formData.get("prescriptionId");
  const resolution = formData.get("resolution");
  const channel = formData.get("channel");
  const note = formData.get("note");
  const token = await getPharmacistToken();

  if (typeof prescriptionId !== "string" || typeof resolution !== "string") {
    return redirectToPharmacistError("outreach_resolved", "Patient outreach resolution details were missing.");
  }

  if (!token) {
    return redirectToPharmacistError("outreach_resolved", "Your pharmacist session expired. Sign in and try again.", {
      prescriptionId: prescriptionId.trim()
    });
  }

  const response = await fetch(`${appConfig.apiBaseUrl}/prescriptions/${prescriptionId.trim()}/outreach-resolution`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({
      resolution: resolution.trim() as OutreachResolution,
      channel: typeof channel === "string" ? (channel.trim() || undefined) as OutreachChannel | undefined : undefined,
      note: typeof note === "string" ? note.trim() : ""
    }),
    cache: "no-store"
  });

  if (!response.ok) {
    return redirectToPharmacistError(
      "outreach_resolved",
      await readPharmacistActionError(response, "Unable to resolve this outreach workflow."),
      { prescriptionId: prescriptionId.trim() }
    );
  }

  revalidatePath("/pharmacist");
  redirectToPharmacistSuccess(prescriptionId.trim(), "outreach_resolved");
}

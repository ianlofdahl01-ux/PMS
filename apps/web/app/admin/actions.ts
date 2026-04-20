"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { pharmacistCookieName } from "../../../../packages/config/src/auth";
import { appConfig } from "../../../../packages/config/src";
import { buildAdminErrorHref, buildAdminSuccessHref } from "./feedback.mjs";
import type {
  AccessScope,
  OperationalExceptionFamily,
  OperationalSettingsView,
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
  PrescriptionWorkflowReason,
  PrescriptionWorkflowState,
  UserRole,
  WorkflowPermission
} from "../../../../packages/shared-contracts/src";

async function getToken() {
  return (await cookies()).get(pharmacistCookieName)?.value;
}

function redirectToAdminError(
  action: string,
  message: string,
  extraParams?: Record<string, string | undefined>
): never {
  return redirect(buildAdminErrorHref(action, message, extraParams));
}

async function readAdminActionError(response: Response, fallbackMessage: string) {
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

const operationalExceptionFamilies: OperationalExceptionFamily[] = [
  "insurance",
  "prescriber",
  "inventory",
  "scheduling",
  "shipment",
  "outreach",
  "patient_response"
];

function parseWorkflowPermissions(formData: FormData) {
  return formData
    .getAll("workflowPermissions")
    .filter((value): value is WorkflowPermission => typeof value === "string");
}

export async function createAdminManagedUser(formData: FormData) {
  const token = await getToken();
  const username = formData.get("username");
  const displayName = formData.get("displayName");
  const role = formData.get("role");
  const accessScope = formData.get("accessScope");
  const assignedPatientIds = formData.get("assignedPatientIds");
  const workflowPermissions = parseWorkflowPermissions(formData);

  if (!token) {
    return redirectToAdminError("invite_user", "Your admin session expired. Sign in and try again.");
  }

  if (
    typeof username !== "string" ||
    typeof displayName !== "string" ||
    typeof role !== "string" ||
    typeof accessScope !== "string"
  ) {
    return redirectToAdminError("invite_user", "User invitation details were missing.");
  }

  const response = await fetch(`${appConfig.apiBaseUrl}/users/invite`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({
      username,
      displayName,
      role: role as UserRole,
      accessScope: accessScope as AccessScope,
      assignedPatientIds: typeof assignedPatientIds === "string"
        ? assignedPatientIds
            .split(",")
            .map((value) => value.trim())
            .filter(Boolean)
        : [],
      workflowPermissions
    }),
    cache: "no-store"
  });

  if (!response.ok) {
    return redirectToAdminError(
      "invite_user",
      await readAdminActionError(response, "Unable to invite this user."),
      { username: username.trim() }
    );
  }

  revalidatePath("/admin");
  redirect(buildAdminSuccessHref("invite_user", { username: username.trim() }));
}

export async function setManagedUserStatus(formData: FormData) {
  const token = await getToken();
  const userId = formData.get("userId");
  const status = formData.get("status");

  if (!token) {
    return redirectToAdminError("user_status_updated", "Your admin session expired. Sign in and try again.");
  }

  if (typeof userId !== "string" || typeof status !== "string") {
    return redirectToAdminError("user_status_updated", "User status details were missing.");
  }

  const response = await fetch(`${appConfig.apiBaseUrl}/users/${userId}/status`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({ status }),
    cache: "no-store"
  });

  if (!response.ok) {
    return redirectToAdminError(
      "user_status_updated",
      await readAdminActionError(response, "Unable to update this user status.")
    );
  }

  revalidatePath("/admin");
}

export async function setManagedUserAccess(formData: FormData) {
  const token = await getToken();
  const userId = formData.get("userId");
  const accessScope = formData.get("accessScope");
  const assignedPatientIds = formData.get("assignedPatientIds");
  const workflowPermissions = parseWorkflowPermissions(formData);

  if (!token) {
    return redirectToAdminError("user_access_updated", "Your admin session expired. Sign in and try again.");
  }

  if (
    typeof userId !== "string" ||
    typeof accessScope !== "string"
  ) {
    return redirectToAdminError("user_access_updated", "User access details were missing.");
  }

  const response = await fetch(`${appConfig.apiBaseUrl}/users/${userId}/access`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({
      accessScope,
      assignedPatientIds: typeof assignedPatientIds === "string"
        ? assignedPatientIds
            .split(",")
            .map((value) => value.trim())
            .filter(Boolean)
        : [],
      workflowPermissions
    }),
    cache: "no-store"
  });

  if (!response.ok) {
    return redirectToAdminError(
      "user_access_updated",
      await readAdminActionError(response, "Unable to update this user access.")
    );
  }

  revalidatePath("/admin");
}

export async function retryNotificationDelivery(formData: FormData) {
  const token = await getToken();
  const notificationId = formData.get("notificationId");

  if (!token) {
    return redirectToAdminError("notification_retry", "Your admin session expired. Sign in and try again.");
  }

  const url =
    typeof notificationId === "string" && notificationId
      ? `${appConfig.apiBaseUrl}/notifications/${notificationId}/retry`
      : `${appConfig.apiBaseUrl}/notifications/retry`;

  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`
    },
    cache: "no-store"
  });

  if (!response.ok) {
    return redirectToAdminError(
      "notification_retry",
      await readAdminActionError(response, "Unable to retry notification delivery.")
    );
  }

  revalidatePath("/admin");
}

export async function runEscalationSweep() {
  const token = await getToken();

  if (!token) {
    return redirectToAdminError("escalation_sweep", "Your admin session expired. Sign in and try again.");
  }

  const response = await fetch(`${appConfig.apiBaseUrl}/operations/escalations/sweep`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`
    },
    cache: "no-store"
  });

  if (!response.ok) {
    return redirectToAdminError(
      "escalation_sweep",
      await readAdminActionError(response, "Unable to run the escalation sweep.")
    );
  }

  revalidatePath("/admin");
}

export async function updateOperationalThresholdSettings(formData: FormData) {
  const token = await getToken();

  if (!token) {
    return redirectToAdminError("thresholds_updated", "Your admin session expired. Sign in and try again.");
  }

  try {
    const readRequiredNumber = (key: string) => {
      const value = formData.get(key);

      if (typeof value !== "string" || !value.trim()) {
        throw new Error(`Missing ${key}`);
      }

      const parsed = Number(value);

      if (!Number.isInteger(parsed) || parsed < 1) {
        throw new Error(`${key} must be a whole number greater than or equal to 1`);
      }

      return parsed;
    };

    const shipmentHealthSignals = formData
      .getAll("shipmentHealthSignals")
      .filter((value): value is "watch" | "worsening" => value === "watch" || value === "worsening");

    if (shipmentHealthSignals.length === 0) {
      throw new Error("Select at least one shipment health signal");
    }

    const response = await fetch(`${appConfig.apiBaseUrl}/operations/analytics/thresholds`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({
        blockedBacklogCount: readRequiredNumber("blockedBacklogCount"),
        shipmentHealthMinimumOpenCount: readRequiredNumber("shipmentHealthMinimumOpenCount"),
        shipmentHealthSignals,
        ownerOverloadActiveCount: readRequiredNumber("ownerOverloadActiveCount"),
        ownerOverloadBlockedCount: readRequiredNumber("ownerOverloadBlockedCount"),
        ownerOverloadOverdueCount: readRequiredNumber("ownerOverloadOverdueCount"),
        ownerOverloadPatientReplyCount: readRequiredNumber("ownerOverloadPatientReplyCount")
      }),
      cache: "no-store"
    });

    if (!response.ok) {
      return redirectToAdminError(
        "thresholds_updated",
        await readAdminActionError(response, "Unable to update operational thresholds.")
      );
    }
  } catch (error) {
    return redirectToAdminError(
      "thresholds_updated",
      error instanceof Error ? error.message : "Unable to update operational thresholds."
    );
  }

  revalidatePath("/admin");
  redirect(buildAdminSuccessHref("thresholds_updated"));
}

export async function updateOperationalWorkflowPolicySettings(formData: FormData) {
  const token = await getToken();

  if (!token) {
    return redirectToAdminError("workflow_policy_updated", "Your admin session expired. Sign in and try again.");
  }

  try {
    const readRequiredNumber = (key: string) => {
      const value = formData.get(key);

      if (typeof value !== "string" || !value.trim()) {
        throw new Error(`Missing ${key}`);
      }

      const parsed = Number(value);

      if (!Number.isInteger(parsed) || parsed < 1) {
        throw new Error(`${key} must be a whole number greater than or equal to 1`);
      }

      return parsed;
    };

    const response = await fetch(`${appConfig.apiBaseUrl}/operations/settings/workflow-policy`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({
        stageSlaHours: {
          received: readRequiredNumber("receivedSlaHours"),
          underReview: readRequiredNumber("underReviewSlaHours"),
          paymentPending: readRequiredNumber("paymentPendingSlaHours"),
          readyForFulfillment: readRequiredNumber("readyForFulfillmentSlaHours")
        },
        escalationPolicy: {
          staleBlockedHours: readRequiredNumber("staleBlockedHours"),
          stalePausedHours: readRequiredNumber("stalePausedHours")
        },
        patientResponseAutomation: {
          reminderIntervalHours: readRequiredNumber("patientResponseReminderIntervalHours"),
          escalationHours: readRequiredNumber("patientResponseEscalationHours"),
          maxReminders: readRequiredNumber("patientResponseMaxReminders")
        },
        familyPolicies: operationalExceptionFamilies.reduce<Record<string, unknown>>((summary, family) => {
          summary[family] = {
            stageSlaHours: {
              received: readRequiredNumber(`${family}ReceivedSlaHours`),
              underReview: readRequiredNumber(`${family}UnderReviewSlaHours`),
              paymentPending: readRequiredNumber(`${family}PaymentPendingSlaHours`),
              readyForFulfillment: readRequiredNumber(`${family}ReadyForFulfillmentSlaHours`)
            },
            escalationPolicy: {
              staleBlockedHours: readRequiredNumber(`${family}StaleBlockedHours`),
              stalePausedHours: readRequiredNumber(`${family}StalePausedHours`)
            },
            patientResponseAutomation: {
              reminderIntervalHours: readRequiredNumber(`${family}PatientResponseReminderIntervalHours`),
              escalationHours: readRequiredNumber(`${family}PatientResponseEscalationHours`),
              maxReminders: readRequiredNumber(`${family}PatientResponseMaxReminders`)
            }
          };
          return summary;
        }, {})
      }),
      cache: "no-store"
    });

    if (!response.ok) {
      return redirectToAdminError(
        "workflow_policy_updated",
        await readAdminActionError(response, "Unable to update workflow policy.")
      );
    }
  } catch (error) {
    return redirectToAdminError(
      "workflow_policy_updated",
      error instanceof Error ? error.message : "Unable to update workflow policy."
    );
  }

  revalidatePath("/admin");
  revalidatePath("/pharmacist");
  redirect(buildAdminSuccessHref("workflow_policy_updated"));
}

export async function resetOperationalWorkflowFamilyPolicySettings(formData: FormData) {
  const token = await getToken();
  const family = formData.get("resetFamilyPolicy");
  const confirmation = formData.get("confirmResetFamilyPolicy");

  if (!token) {
    return redirectToAdminError("workflow_family_reset", "Your admin session expired. Sign in and try again.");
  }

  const normalizedFamily = typeof family === "string" ? family.trim() : "";

  try {
    if (
      !normalizedFamily ||
      !operationalExceptionFamilies.includes(normalizedFamily as OperationalExceptionFamily)
    ) {
      throw new Error("Missing workflow family");
    }

    if (confirmation !== normalizedFamily) {
      throw new Error("Confirm the family reset before continuing");
    }

    const settingsResponse = await fetch(`${appConfig.apiBaseUrl}/operations/settings`, {
      headers: {
        Authorization: `Bearer ${token}`
      },
      cache: "no-store"
    });

    if (!settingsResponse.ok) {
      return redirectToAdminError(
        "workflow_family_reset",
        await readAdminActionError(settingsResponse, "Unable to load workflow settings."),
        { family: normalizedFamily }
      );
    }

    const settingsView = (await settingsResponse.json()) as OperationalSettingsView;
    const workflowPolicy = settingsView.workflowPolicy;
    const updatedWorkflowPolicy = {
      ...workflowPolicy,
      familyPolicies: {
        ...workflowPolicy.familyPolicies,
        [normalizedFamily]: {
          stageSlaHours: {
            ...workflowPolicy.stageSlaHours
          },
          escalationPolicy: {
            ...workflowPolicy.escalationPolicy
          },
          patientResponseAutomation: {
            ...workflowPolicy.patientResponseAutomation
          }
        }
      }
    };

    const response = await fetch(`${appConfig.apiBaseUrl}/operations/settings/workflow-policy`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify(updatedWorkflowPolicy),
      cache: "no-store"
    });

    if (!response.ok) {
      return redirectToAdminError(
        "workflow_family_reset",
        await readAdminActionError(response, "Unable to reset this family workflow policy."),
        { family: normalizedFamily }
      );
    }
  } catch (error) {
    return redirectToAdminError(
      "workflow_family_reset",
      error instanceof Error ? error.message : "Unable to reset this family workflow policy.",
      normalizedFamily ? { family: normalizedFamily } : undefined
    );
  }

  revalidatePath("/admin");
  revalidatePath("/pharmacist");
  redirect(buildAdminSuccessHref("workflow_family_reset", { family: normalizedFamily }));
}

export async function resetAllOperationalWorkflowFamilyPolicySettings(formData: FormData) {
  const token = await getToken();
  const confirmation = formData.get("confirmResetAllFamilyPolicies");

  if (!token) {
    return redirectToAdminError("workflow_all_families_reset", "Your admin session expired. Sign in and try again.");
  }

  try {
    if (confirmation !== "yes") {
      throw new Error("Confirm the full reset before continuing");
    }

    const settingsResponse = await fetch(`${appConfig.apiBaseUrl}/operations/settings`, {
      headers: {
        Authorization: `Bearer ${token}`
      },
      cache: "no-store"
    });

    if (!settingsResponse.ok) {
      return redirectToAdminError(
        "workflow_all_families_reset",
        await readAdminActionError(settingsResponse, "Unable to load workflow settings.")
      );
    }

    const settingsView = (await settingsResponse.json()) as OperationalSettingsView;
    const workflowPolicy = settingsView.workflowPolicy;
    const updatedWorkflowPolicy = {
      ...workflowPolicy,
      familyPolicies: operationalExceptionFamilies.reduce<Record<string, unknown>>((summary, family) => {
        summary[family] = {
          stageSlaHours: {
            ...workflowPolicy.stageSlaHours
          },
          escalationPolicy: {
            ...workflowPolicy.escalationPolicy
          },
          patientResponseAutomation: {
            ...workflowPolicy.patientResponseAutomation
          }
        };
        return summary;
      }, {})
    };

    const response = await fetch(`${appConfig.apiBaseUrl}/operations/settings/workflow-policy`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify(updatedWorkflowPolicy),
      cache: "no-store"
    });

    if (!response.ok) {
      return redirectToAdminError(
        "workflow_all_families_reset",
        await readAdminActionError(response, "Unable to reset all family workflow policies.")
      );
    }
  } catch (error) {
    return redirectToAdminError(
      "workflow_all_families_reset",
      error instanceof Error ? error.message : "Unable to reset all family workflow policies."
    );
  }

  revalidatePath("/admin");
  revalidatePath("/pharmacist");
  redirect(buildAdminSuccessHref("workflow_all_families_reset"));
}

export async function regenerateUserInvitation(formData: FormData) {
  const token = await getToken();
  const userId = formData.get("userId");

  if (!token) {
    return redirectToAdminError("invitation_regenerated", "Your admin session expired. Sign in and try again.");
  }

  if (typeof userId !== "string") {
    return redirectToAdminError("invitation_regenerated", "Invitation details were missing.");
  }

  const response = await fetch(`${appConfig.apiBaseUrl}/users/${userId}/invite`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`
    },
    cache: "no-store"
  });

  if (!response.ok) {
    return redirectToAdminError(
      "invitation_regenerated",
      await readAdminActionError(response, "Unable to regenerate this invitation.")
    );
  }

  revalidatePath("/admin");
}

export async function generateUserPasswordReset(formData: FormData) {
  const token = await getToken();
  const userId = formData.get("userId");
  const username = formData.get("username");

  if (!token) {
    return redirectToAdminError("password_reset_generated", "Your admin session expired. Sign in and try again.");
  }

  if (typeof userId !== "string") {
    return redirectToAdminError("password_reset_generated", "Password reset details were missing.");
  }

  const response = await fetch(`${appConfig.apiBaseUrl}/users/${userId}/password-reset`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`
    },
    cache: "no-store"
  });

  if (!response.ok) {
    return redirectToAdminError(
      "password_reset_generated",
      await readAdminActionError(response, "Unable to generate a password reset."),
      typeof username === "string" ? { username: username.trim() } : undefined
    );
  }

  revalidatePath("/admin");
  if (typeof username === "string" && username.trim()) {
    redirect(buildAdminSuccessHref("password_reset_generated", { username: username.trim() }));
  }
}

export async function revokeUserInvitation(formData: FormData) {
  const token = await getToken();
  const userId = formData.get("userId");

  if (!token) {
    return redirectToAdminError("invitation_revoked", "Your admin session expired. Sign in and try again.");
  }

  if (typeof userId !== "string") {
    return redirectToAdminError("invitation_revoked", "Invitation details were missing.");
  }

  const response = await fetch(`${appConfig.apiBaseUrl}/users/${userId}/invite/revoke`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`
    },
    cache: "no-store"
  });

  if (!response.ok) {
    return redirectToAdminError(
      "invitation_revoked",
      await readAdminActionError(response, "Unable to revoke this invitation.")
    );
  }

  revalidatePath("/admin");
}

export async function revokeUserPasswordReset(formData: FormData) {
  const token = await getToken();
  const userId = formData.get("userId");

  if (!token) {
    return redirectToAdminError("password_reset_revoked", "Your admin session expired. Sign in and try again.");
  }

  if (typeof userId !== "string") {
    return redirectToAdminError("password_reset_revoked", "Password reset details were missing.");
  }

  const response = await fetch(`${appConfig.apiBaseUrl}/users/${userId}/password-reset/revoke`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`
    },
    cache: "no-store"
  });

  if (!response.ok) {
    return redirectToAdminError(
      "password_reset_revoked",
      await readAdminActionError(response, "Unable to revoke this password reset.")
    );
  }

  revalidatePath("/admin");
}

export async function reassignControlTowerPrescription(formData: FormData) {
  const token = await getToken();
  const prescriptionId = formData.get("prescriptionId");
  const assignedPharmacistUsername = formData.get("assignedPharmacistUsername");
  const note = formData.get("note");

  if (!token) {
    return redirectToAdminError("prescription_reassigned", "Your admin session expired. Sign in and try again.");
  }

  if (typeof prescriptionId !== "string") {
    return redirectToAdminError("prescription_reassigned", "Prescription reassignment details were missing.");
  }

  const normalizedPrescriptionId = prescriptionId.trim();
  const normalizedOwner =
    typeof assignedPharmacistUsername === "string" ? assignedPharmacistUsername.trim() : "";
  const normalizedNote = typeof note === "string" ? note.trim() : "";

  const response = await fetch(`${appConfig.apiBaseUrl}/prescriptions/${normalizedPrescriptionId}/assignment`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({
      assignedPharmacistUsername: normalizedOwner || null,
      note: normalizedNote || undefined
    }),
    cache: "no-store"
  });

  if (!response.ok) {
    return redirectToAdminError(
      "prescription_reassigned",
      await readAdminActionError(response, "Unable to reassign this prescription."),
      { prescriptionId: normalizedPrescriptionId }
    );
  }

  revalidatePath("/admin");
}

export async function setControlTowerWorkflow(formData: FormData) {
  const token = await getToken();
  const prescriptionId = formData.get("prescriptionId");
  const workflowState = formData.get("workflowState");
  const reason = formData.get("reason");
  const note = formData.get("note");
  const snoozedUntil = formData.get("snoozedUntil");

  if (!token) {
    return redirectToAdminError("workflow_updated", "Your admin session expired. Sign in and try again.");
  }

  if (typeof prescriptionId !== "string" || typeof workflowState !== "string") {
    return redirectToAdminError("workflow_updated", "Workflow update details were missing.");
  }

  const normalizedPrescriptionId = prescriptionId.trim();

  const response = await fetch(`${appConfig.apiBaseUrl}/prescriptions/${normalizedPrescriptionId}/workflow-state`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({
      workflowState: workflowState.trim() as PrescriptionWorkflowState,
      reason:
        typeof reason === "string" && reason.trim()
          ? (reason.trim() as PrescriptionWorkflowReason)
          : undefined,
      insuranceIssueSubtype:
        typeof formData.get("insuranceIssueSubtype") === "string" && (formData.get("insuranceIssueSubtype") as string).trim()
          ? ((formData.get("insuranceIssueSubtype") as string).trim() as InsuranceIssueSubtype)
          : undefined,
      prescriberIssueSubtype:
        typeof formData.get("prescriberIssueSubtype") === "string" && (formData.get("prescriberIssueSubtype") as string).trim()
          ? ((formData.get("prescriberIssueSubtype") as string).trim() as PrescriberIssueSubtype)
          : undefined,
      inventoryIssueSubtype:
        typeof formData.get("inventoryIssueSubtype") === "string" && (formData.get("inventoryIssueSubtype") as string).trim()
          ? ((formData.get("inventoryIssueSubtype") as string).trim() as InventoryIssueSubtype)
          : undefined,
      schedulingFulfillmentIssueSubtype:
        typeof formData.get("schedulingFulfillmentIssueSubtype") === "string" &&
        (formData.get("schedulingFulfillmentIssueSubtype") as string).trim()
          ? ((formData.get("schedulingFulfillmentIssueSubtype") as string).trim() as SchedulingFulfillmentIssueSubtype)
          : undefined,
      shipmentIssueSubtype:
        typeof formData.get("shipmentIssueSubtype") === "string" && (formData.get("shipmentIssueSubtype") as string).trim()
          ? ((formData.get("shipmentIssueSubtype") as string).trim() as ShipmentIssueSubtype)
          : undefined,
      note: typeof note === "string" ? note.trim() || undefined : undefined,
      snoozedUntil: typeof snoozedUntil === "string" ? snoozedUntil.trim() || undefined : undefined
    }),
    cache: "no-store"
  });

  if (!response.ok) {
    return redirectToAdminError(
      "workflow_updated",
      await readAdminActionError(response, "Unable to update this workflow state."),
      { prescriptionId: normalizedPrescriptionId }
    );
  }

  revalidatePath("/admin");
}

export async function logControlTowerOutreachAttempt(formData: FormData) {
  const token = await getToken();
  const prescriptionId = formData.get("prescriptionId");
  const channel = formData.get("channel");
  const note = formData.get("note");

  if (!token) {
    return redirectToAdminError("outreach_logged", "Your admin session expired. Sign in and try again.");
  }

  if (typeof prescriptionId !== "string" || typeof channel !== "string") {
    return redirectToAdminError("outreach_logged", "Patient outreach details were missing.");
  }

  const normalizedPrescriptionId = prescriptionId.trim();

  const response = await fetch(`${appConfig.apiBaseUrl}/prescriptions/${normalizedPrescriptionId}/outreach`, {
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
    return redirectToAdminError(
      "outreach_logged",
      await readAdminActionError(response, "Unable to log this patient outreach attempt."),
      { prescriptionId: normalizedPrescriptionId }
    );
  }

  revalidatePath("/admin");
}

export async function resolveControlTowerOutreach(formData: FormData) {
  const token = await getToken();
  const prescriptionId = formData.get("prescriptionId");
  const resolution = formData.get("resolution");
  const channel = formData.get("channel");
  const note = formData.get("note");

  if (!token) {
    return redirectToAdminError("outreach_resolved", "Your admin session expired. Sign in and try again.");
  }

  if (typeof prescriptionId !== "string" || typeof resolution !== "string") {
    return redirectToAdminError("outreach_resolved", "Patient outreach resolution details were missing.");
  }

  const normalizedPrescriptionId = prescriptionId.trim();

  const response = await fetch(`${appConfig.apiBaseUrl}/prescriptions/${normalizedPrescriptionId}/outreach-resolution`, {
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
    return redirectToAdminError(
      "outreach_resolved",
      await readAdminActionError(response, "Unable to resolve this outreach workflow."),
      { prescriptionId: normalizedPrescriptionId }
    );
  }

  revalidatePath("/admin");
}

export async function logControlTowerPayerOutreachAttempt(formData: FormData) {
  const token = await getToken();
  const prescriptionId = formData.get("prescriptionId");
  const channel = formData.get("channel");
  const note = formData.get("note");
  const insuranceIssueSubtype = formData.get("insuranceIssueSubtype");

  if (!token) {
    return redirectToAdminError("payer_outreach_logged", "Your admin session expired. Sign in and try again.");
  }

  if (typeof prescriptionId !== "string" || typeof channel !== "string") {
    return redirectToAdminError("payer_outreach_logged", "Payer outreach details were missing.");
  }

  const normalizedPrescriptionId = prescriptionId.trim();

  const response = await fetch(`${appConfig.apiBaseUrl}/prescriptions/${normalizedPrescriptionId}/payer-outreach`, {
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
    return redirectToAdminError(
      "payer_outreach_logged",
      await readAdminActionError(response, "Unable to log this payer outreach attempt."),
      { prescriptionId: normalizedPrescriptionId }
    );
  }

  revalidatePath("/admin");
}

export async function resolveControlTowerInsurance(formData: FormData) {
  const token = await getToken();
  const prescriptionId = formData.get("prescriptionId");
  const resolution = formData.get("resolution");
  const channel = formData.get("channel");
  const note = formData.get("note");
  const insuranceIssueSubtype = formData.get("insuranceIssueSubtype");

  if (!token) {
    return redirectToAdminError("insurance_resolved", "Your admin session expired. Sign in and try again.");
  }

  if (typeof prescriptionId !== "string" || typeof resolution !== "string") {
    return redirectToAdminError("insurance_resolved", "Insurance resolution details were missing.");
  }

  const normalizedPrescriptionId = prescriptionId.trim();

  const response = await fetch(`${appConfig.apiBaseUrl}/prescriptions/${normalizedPrescriptionId}/insurance-resolution`, {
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
      note: typeof note === "string" ? note.trim() : ""
    }),
    cache: "no-store"
  });

  if (!response.ok) {
    return redirectToAdminError(
      "insurance_resolved",
      await readAdminActionError(response, "Unable to resolve this insurance workflow."),
      { prescriptionId: normalizedPrescriptionId }
    );
  }

  revalidatePath("/admin");
  redirect(buildAdminSuccessHref("insurance_resolved", {
    prescriptionId: normalizedPrescriptionId,
    filterPrescriptionId: normalizedPrescriptionId
  }));
}

export async function logControlTowerPrescriberOutreachAttempt(formData: FormData) {
  const token = await getToken();
  const prescriptionId = formData.get("prescriptionId");
  const channel = formData.get("channel");
  const note = formData.get("note");
  const prescriberIssueSubtype = formData.get("prescriberIssueSubtype");

  if (!token) {
    return redirectToAdminError("prescriber_outreach_logged", "Your admin session expired. Sign in and try again.");
  }

  if (typeof prescriptionId !== "string" || typeof channel !== "string") {
    return redirectToAdminError("prescriber_outreach_logged", "Prescriber outreach details were missing.");
  }

  const normalizedPrescriptionId = prescriptionId.trim();

  const response = await fetch(`${appConfig.apiBaseUrl}/prescriptions/${normalizedPrescriptionId}/prescriber-outreach`, {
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
    return redirectToAdminError(
      "prescriber_outreach_logged",
      await readAdminActionError(response, "Unable to log this prescriber outreach attempt."),
      { prescriptionId: normalizedPrescriptionId }
    );
  }

  revalidatePath("/admin");
}

export async function resolveControlTowerPrescriber(formData: FormData) {
  const token = await getToken();
  const prescriptionId = formData.get("prescriptionId");
  const resolution = formData.get("resolution");
  const channel = formData.get("channel");
  const note = formData.get("note");
  const prescriberIssueSubtype = formData.get("prescriberIssueSubtype");

  if (!token) {
    return redirectToAdminError("prescriber_resolved", "Your admin session expired. Sign in and try again.");
  }

  if (typeof prescriptionId !== "string" || typeof resolution !== "string") {
    return redirectToAdminError("prescriber_resolved", "Prescriber resolution details were missing.");
  }

  const normalizedPrescriptionId = prescriptionId.trim();

  const response = await fetch(`${appConfig.apiBaseUrl}/prescriptions/${normalizedPrescriptionId}/prescriber-resolution`, {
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
      note: typeof note === "string" ? note.trim() : ""
    }),
    cache: "no-store"
  });

  if (!response.ok) {
    return redirectToAdminError(
      "prescriber_resolved",
      await readAdminActionError(response, "Unable to resolve this prescriber workflow."),
      { prescriptionId: normalizedPrescriptionId }
    );
  }

  revalidatePath("/admin");
}

export async function reviewControlTowerProviderReply(formData: FormData) {
  const token = await getToken();
  const prescriptionId = formData.get("prescriptionId");
  const providerReplyMessage = formData.get("providerReplyMessage");
  const prescriberIssueSubtype = formData.get("prescriberIssueSubtype");

  if (!token) {
    return redirectToAdminError("provider_reply_reviewed", "Your admin session expired. Sign in and try again.");
  }

  if (typeof prescriptionId !== "string") {
    return redirectToAdminError("provider_reply_reviewed", "Provider reply details were missing.");
  }

  const normalizedPrescriptionId = prescriptionId.trim();
  const normalizedMessage = typeof providerReplyMessage === "string" ? providerReplyMessage.trim() : "";
  const note = normalizedMessage
    ? `Reviewed provider secure update: ${normalizedMessage}`
    : "Reviewed provider secure update and resumed pharmacist follow-up.";

  const response = await fetch(`${appConfig.apiBaseUrl}/prescriptions/${normalizedPrescriptionId}/prescriber-resolution`, {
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
    return redirectToAdminError(
      "provider_reply_reviewed",
      await readAdminActionError(response, "Unable to mark this provider reply as reviewed."),
      { prescriptionId: normalizedPrescriptionId }
    );
  }

  revalidatePath("/admin");
  redirect(buildAdminSuccessHref("provider_reply_reviewed", { prescriptionId: normalizedPrescriptionId }));
}

export async function logControlTowerSupplierOutreachAttempt(formData: FormData) {
  const token = await getToken();
  const prescriptionId = formData.get("prescriptionId");
  const channel = formData.get("channel");
  const note = formData.get("note");
  const inventoryIssueSubtype = formData.get("inventoryIssueSubtype");

  if (!token) {
    return redirectToAdminError("supplier_outreach_logged", "Your admin session expired. Sign in and try again.");
  }

  if (typeof prescriptionId !== "string" || typeof channel !== "string") {
    return redirectToAdminError("supplier_outreach_logged", "Supplier outreach details were missing.");
  }

  const normalizedPrescriptionId = prescriptionId.trim();

  const response = await fetch(`${appConfig.apiBaseUrl}/prescriptions/${normalizedPrescriptionId}/supplier-outreach`, {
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
    return redirectToAdminError(
      "supplier_outreach_logged",
      await readAdminActionError(response, "Unable to log this supplier outreach attempt."),
      { prescriptionId: normalizedPrescriptionId }
    );
  }

  revalidatePath("/admin");
}

export async function resolveControlTowerInventory(formData: FormData) {
  const token = await getToken();
  const prescriptionId = formData.get("prescriptionId");
  const resolution = formData.get("resolution");
  const channel = formData.get("channel");
  const note = formData.get("note");
  const inventoryIssueSubtype = formData.get("inventoryIssueSubtype");

  if (!token) {
    return redirectToAdminError("inventory_resolved", "Your admin session expired. Sign in and try again.");
  }

  if (typeof prescriptionId !== "string" || typeof resolution !== "string") {
    return redirectToAdminError("inventory_resolved", "Inventory resolution details were missing.");
  }

  const normalizedPrescriptionId = prescriptionId.trim();

  const response = await fetch(`${appConfig.apiBaseUrl}/prescriptions/${normalizedPrescriptionId}/inventory-resolution`, {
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
      note: typeof note === "string" ? note.trim() : ""
    }),
    cache: "no-store"
  });

  if (!response.ok) {
    return redirectToAdminError(
      "inventory_resolved",
      await readAdminActionError(response, "Unable to resolve this inventory workflow."),
      { prescriptionId: normalizedPrescriptionId }
    );
  }

  revalidatePath("/admin");
}

export async function logControlTowerSchedulingOutreachAttempt(formData: FormData) {
  const token = await getToken();
  const prescriptionId = formData.get("prescriptionId");
  const channel = formData.get("channel");
  const note = formData.get("note");
  const schedulingFulfillmentIssueSubtype = formData.get("schedulingFulfillmentIssueSubtype");

  if (!token) {
    return redirectToAdminError("scheduling_outreach_logged", "Your admin session expired. Sign in and try again.");
  }

  if (typeof prescriptionId !== "string" || typeof channel !== "string") {
    return redirectToAdminError("scheduling_outreach_logged", "Scheduling outreach details were missing.");
  }

  const normalizedPrescriptionId = prescriptionId.trim();

  const response = await fetch(`${appConfig.apiBaseUrl}/prescriptions/${normalizedPrescriptionId}/scheduling-outreach`, {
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
    return redirectToAdminError(
      "scheduling_outreach_logged",
      await readAdminActionError(response, "Unable to log this scheduling outreach attempt."),
      { prescriptionId: normalizedPrescriptionId }
    );
  }

  revalidatePath("/admin");
}

export async function resolveControlTowerScheduling(formData: FormData) {
  const token = await getToken();
  const prescriptionId = formData.get("prescriptionId");
  const resolution = formData.get("resolution");
  const channel = formData.get("channel");
  const note = formData.get("note");
  const schedulingFulfillmentIssueSubtype = formData.get("schedulingFulfillmentIssueSubtype");

  if (!token) {
    return redirectToAdminError("scheduling_resolved", "Your admin session expired. Sign in and try again.");
  }

  if (typeof prescriptionId !== "string" || typeof resolution !== "string") {
    return redirectToAdminError("scheduling_resolved", "Scheduling resolution details were missing.");
  }

  const normalizedPrescriptionId = prescriptionId.trim();

  const response = await fetch(`${appConfig.apiBaseUrl}/prescriptions/${normalizedPrescriptionId}/scheduling-resolution`, {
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
      note: typeof note === "string" ? note.trim() : ""
    }),
    cache: "no-store"
  });

  if (!response.ok) {
    return redirectToAdminError(
      "scheduling_resolved",
      await readAdminActionError(response, "Unable to resolve this scheduling workflow."),
      { prescriptionId: normalizedPrescriptionId }
    );
  }

  revalidatePath("/admin");
}

export async function logControlTowerCarrierOutreachAttempt(formData: FormData) {
  const token = await getToken();
  const prescriptionId = formData.get("prescriptionId");
  const channel = formData.get("channel");
  const note = formData.get("note");
  const shipmentIssueSubtype = formData.get("shipmentIssueSubtype");

  if (!token) {
    return redirectToAdminError("carrier_outreach_logged", "Your admin session expired. Sign in and try again.");
  }

  if (typeof prescriptionId !== "string" || typeof channel !== "string") {
    return redirectToAdminError("carrier_outreach_logged", "Carrier outreach details were missing.");
  }

  const normalizedPrescriptionId = prescriptionId.trim();

  const response = await fetch(`${appConfig.apiBaseUrl}/prescriptions/${normalizedPrescriptionId}/carrier-outreach`, {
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
    return redirectToAdminError(
      "carrier_outreach_logged",
      await readAdminActionError(response, "Unable to log this carrier outreach attempt."),
      { prescriptionId: normalizedPrescriptionId }
    );
  }

  revalidatePath("/admin");
}

export async function resolveControlTowerShipment(formData: FormData) {
  const token = await getToken();
  const prescriptionId = formData.get("prescriptionId");
  const resolution = formData.get("resolution");
  const channel = formData.get("channel");
  const note = formData.get("note");
  const shipmentIssueSubtype = formData.get("shipmentIssueSubtype");

  if (!token) {
    return redirectToAdminError("shipment_resolved", "Your admin session expired. Sign in and try again.");
  }

  if (typeof prescriptionId !== "string" || typeof resolution !== "string") {
    return redirectToAdminError("shipment_resolved", "Shipment resolution details were missing.");
  }

  const normalizedPrescriptionId = prescriptionId.trim();

  const response = await fetch(`${appConfig.apiBaseUrl}/prescriptions/${normalizedPrescriptionId}/shipment-resolution`, {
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
      note: typeof note === "string" ? note.trim() : ""
    }),
    cache: "no-store"
  });

  if (!response.ok) {
    return redirectToAdminError(
      "shipment_resolved",
      await readAdminActionError(response, "Unable to resolve this shipment workflow."),
      { prescriptionId: normalizedPrescriptionId }
    );
  }

  revalidatePath("/admin");
  redirect(buildAdminSuccessHref("shipment_resolved", {
    prescriptionId: normalizedPrescriptionId,
    filterPrescriptionId: normalizedPrescriptionId
  }));
}

import { createServer } from "node:http";
import { appConfig } from "../../../packages/config/src";
import { createSessionToken, verifySessionToken } from "../../../packages/config/src/auth";
import { ensurePostgresSchema, isPostgresEnabled } from "../../../packages/config/src/postgres";
import type {
  CreateIntakeSubmissionInput,
  CreatePrescriberIntakeSubmissionInput,
  CreateUserInput,
  DomainEvent,
  InvitationAcceptanceInput,
  InviteUserInput,
  NotificationRecord,
  OperationalExceptionFamily,
  PasswordResetInput,
  PasswordResetRequestInput,
  PrescriptionStatusView,
  UpdateOperationalAnalyticsThresholdsInput,
  UpdateOperationalWorkflowPolicyInput,
  UpdateUserAccessInput,
  UpdateUserStatusInput,
  UserProfile,
  UserRole,
  WorkflowPermission
} from "../../../packages/shared-contracts/src";
import { publishDomainEvent } from "../../event-service/src/service";
import {
  dismissNotification,
  listNotifications,
  markNotificationRead,
  processNotificationWebhook,
  retryNotifications
} from "../../notification-service/src/service";
import { getPatient } from "../../patient-service/src/service";
import { getPrescription } from "../../prescription-service/src/service";
import { recordAuditEvent } from "../../compliance-audit-service/src/service";
import {
  acceptInvitation,
  authenticateUser,
  canAccessPatientData,
  createPasswordResetForUser,
  createUser,
  getUserById,
  hasWorkflowPermission,
  inviteUser,
  listUsers,
  regenerateInvitationForUser,
  revokeUserToken,
  requestPasswordReset,
  resetPassword,
  updateUserAccess,
  updateUserStatus
} from "../../user-service/src/service";
import {
  createIntakeSubmission,
  createPrescriberIntakeSubmission,
  acknowledgePrescriptionHandoff,
  assignPrescriptionOwner,
  getAuditTrail,
  getPharmacistQueue,
  logPayerOutreachAttempt,
  logPrescriberOutreachAttempt,
  logCarrierOutreachAttempt,
  logSchedulingOutreachAttempt,
  logSupplierOutreachAttempt,
  logOutreachAttempt,
  requestRefillForPrescription,
  recordPatientResponse,
  reviewRefillRequest,
  updateShipmentProgressForPrescription,
  updatePrescriptionNotificationPreferences,
  resolveInsuranceWorkflow,
  resolveInventoryWorkflow,
  resolveShipmentWorkflow,
  resolveSchedulingFulfillmentWorkflow,
  resolvePrescriberWorkflow,
  resolveOutreachWorkflow,
  buildPrescriptionStatusView,
  getPrescriptionStatus,
  getPrescriptionTimeline,
  getRecentEvents,
  getOperationalAnalytics,
  getOperationalAnalyticsThresholdView,
  getOperationalSettingsView,
  movePrescriptionToWorkflowState,
  movePrescriptionToStatus,
  lookupProviderPrescriptionStatus,
  submitProviderResponse,
  lookupPatientPrescriptionStatus,
  runOperationalEscalationSweep,
  recordQueueViewed
} from "./intake-service";
import {
  updateOperationalAnalyticsThresholds,
  updateOperationalWorkflowPolicy
} from "../../operations-settings-service/src/service";
import {
  validateInsuranceResolution,
  validateInventoryResolution,
  validateOperationalAnalyticsThresholds,
  validateOperationalWorkflowPolicy,
  parsePrescriptionStatus,
  validateCarrierOutreachAttempt,
  validateIntakeInput,
  validatePrescriberIntakeInput,
  validatePayerOutreachAttempt,
  validatePrescriberOutreachAttempt,
  validatePrescriberResolution,
  validateShipmentResolution,
  validateSchedulingFulfillmentResolution,
  validateSchedulingOutreachAttempt,
  validateSupplierOutreachAttempt,
  validateOutreachAttempt,
  validateOutreachResolution,
  validatePatientPrescriptionLookup,
  validatePatientResponse,
  validatePatientNotificationPreferences,
  validateRefillRequest,
  validateShipmentProgressUpdate,
  validateStatusUpdate,
  validateWorkflowUpdate
} from "./validation";

function sendJson(response: import("node:http").ServerResponse, statusCode: number, payload: unknown) {
  response.writeHead(statusCode, { "Content-Type": "application/json" });
  response.end(JSON.stringify(payload));
}

async function readBody<T>(request: import("node:http").IncomingMessage): Promise<T> {
  const chunks: Buffer[] = [];

  for await (const chunk of request) {
    chunks.push(Buffer.from(chunk));
  }

  return JSON.parse(Buffer.concat(chunks).toString("utf8")) as T;
}

function extractPrescriptionId(url: string) {
  const match = url.match(/^\/prescriptions\/([^/]+)\/status$/);
  return match?.[1] ?? null;
}

function extractPrescriptionAssignmentId(url: string) {
  const match = url.match(/^\/prescriptions\/([^/]+)\/assignment$/);
  return match?.[1] ?? null;
}

function extractPrescriptionWorkflowStateId(url: string) {
  const match = url.match(/^\/prescriptions\/([^/]+)\/workflow-state$/);
  return match?.[1] ?? null;
}

function extractPrescriptionPatientResponseId(url: string) {
  const match = url.match(/^\/prescriptions\/([^/]+)\/patient-response$/);
  return match?.[1] ?? null;
}

function extractPrescriptionRefillRequestId(url: string) {
  const match = url.match(/^\/prescriptions\/([^/]+)\/refill-request$/);
  return match?.[1] ?? null;
}

function extractPrescriptionRefillReviewId(url: string) {
  const match = url.match(/^\/prescriptions\/([^/]+)\/refill-request\/review$/);
  return match?.[1] ?? null;
}

function extractPrescriptionShipmentProgressId(url: string) {
  const match = url.match(/^\/prescriptions\/([^/]+)\/shipment-progress$/);
  return match?.[1] ?? null;
}

function extractPrescriptionNotificationPreferencesId(url: string) {
  const match = url.match(/^\/prescriptions\/([^/]+)\/notification-preferences$/);
  return match?.[1] ?? null;
}

function extractPrescriptionOutreachId(url: string) {
  const match = url.match(/^\/prescriptions\/([^/]+)\/outreach$/);
  return match?.[1] ?? null;
}

function extractPrescriptionPayerOutreachId(url: string) {
  const match = url.match(/^\/prescriptions\/([^/]+)\/payer-outreach$/);
  return match?.[1] ?? null;
}

function extractPrescriptionInsuranceResolutionId(url: string) {
  const match = url.match(/^\/prescriptions\/([^/]+)\/insurance-resolution$/);
  return match?.[1] ?? null;
}

function extractPrescriptionPrescriberOutreachId(url: string) {
  const match = url.match(/^\/prescriptions\/([^/]+)\/prescriber-outreach$/);
  return match?.[1] ?? null;
}

function extractPrescriptionPrescriberResolutionId(url: string) {
  const match = url.match(/^\/prescriptions\/([^/]+)\/prescriber-resolution$/);
  return match?.[1] ?? null;
}

function extractPrescriptionSupplierOutreachId(url: string) {
  const match = url.match(/^\/prescriptions\/([^/]+)\/supplier-outreach$/);
  return match?.[1] ?? null;
}

function extractPrescriptionInventoryResolutionId(url: string) {
  const match = url.match(/^\/prescriptions\/([^/]+)\/inventory-resolution$/);
  return match?.[1] ?? null;
}

function extractPrescriptionSchedulingOutreachId(url: string) {
  const match = url.match(/^\/prescriptions\/([^/]+)\/scheduling-outreach$/);
  return match?.[1] ?? null;
}

function extractPrescriptionSchedulingFulfillmentResolutionId(url: string) {
  const match = url.match(/^\/prescriptions\/([^/]+)\/scheduling-resolution$/);
  return match?.[1] ?? null;
}

function extractPrescriptionCarrierOutreachId(url: string) {
  const match = url.match(/^\/prescriptions\/([^/]+)\/carrier-outreach$/);
  return match?.[1] ?? null;
}

function extractPrescriptionShipmentResolutionId(url: string) {
  const match = url.match(/^\/prescriptions\/([^/]+)\/shipment-resolution$/);
  return match?.[1] ?? null;
}

function extractPrescriptionOutreachResolutionId(url: string) {
  const match = url.match(/^\/prescriptions\/([^/]+)\/outreach-resolution$/);
  return match?.[1] ?? null;
}

function extractPrescriptionHandoffAcknowledgementId(url: string) {
  const match = url.match(/^\/prescriptions\/([^/]+)\/handoff-acknowledgement$/);
  return match?.[1] ?? null;
}

function extractPrescriptionTimelineId(url: string) {
  const match = url.match(/^\/prescriptions\/([^/]+)\/timeline$/);
  return match?.[1] ?? null;
}

function extractUserStatusId(url: string) {
  const match = url.match(/^\/users\/([^/]+)\/status$/);
  return match?.[1] ?? null;
}

function extractUserAccessId(url: string) {
  const match = url.match(/^\/users\/([^/]+)\/access$/);
  return match?.[1] ?? null;
}

function extractUserInviteId(url: string) {
  const match = url.match(/^\/users\/([^/]+)\/invite$/);
  return match?.[1] ?? null;
}

function extractUserPasswordResetId(url: string) {
  const match = url.match(/^\/users\/([^/]+)\/password-reset$/);
  return match?.[1] ?? null;
}

function extractUserInviteRevokeId(url: string) {
  const match = url.match(/^\/users\/([^/]+)\/invite\/revoke$/);
  return match?.[1] ?? null;
}

function extractUserPasswordResetRevokeId(url: string) {
  const match = url.match(/^\/users\/([^/]+)\/password-reset\/revoke$/);
  return match?.[1] ?? null;
}

function extractQueueStatus(url: string) {
  const parsedUrl = new URL(url, "http://localhost");
  return parsedUrl.searchParams.get("status") ?? undefined;
}

function extractNotificationRetryId(url: string) {
  const match = url.match(/^\/notifications\/([^/]+)\/retry$/);
  return match?.[1] ?? null;
}

function extractNotificationReadId(url: string) {
  const match = url.match(/^\/notifications\/([^/]+)\/read$/);
  return match?.[1] ?? null;
}

function extractNotificationDismissId(url: string) {
  const match = url.match(/^\/notifications\/([^/]+)\/dismiss$/);
  return match?.[1] ?? null;
}

function extractNotificationWebhookChannel(url: string) {
  const match = url.match(/^\/notifications\/webhooks\/([^/]+)$/);
  return match?.[1] ?? null;
}

function getBearerToken(request: import("node:http").IncomingMessage) {
  const header = request.headers.authorization;
  return header?.startsWith("Bearer ") ? header.slice("Bearer ".length) : undefined;
}

function hasRole(role: UserRole, allowedRoles: UserRole[]) {
  return allowedRoles.includes(role);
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

function summarizeWorkflowFamilyPolicy(
  policy: UpdateOperationalWorkflowPolicyInput["familyPolicies"][OperationalExceptionFamily]
) {
  return [
    `sla ${policy.stageSlaHours.received}/${policy.stageSlaHours.underReview}/${policy.stageSlaHours.paymentPending}/${policy.stageSlaHours.readyForFulfillment}`,
    `stale ${policy.escalationPolicy.staleBlockedHours}/${policy.escalationPolicy.stalePausedHours}`,
    `patient ${policy.patientResponseAutomation.reminderIntervalHours}/${policy.patientResponseAutomation.escalationHours}/${policy.patientResponseAutomation.maxReminders}`
  ].join(" | ");
}

async function requireAuthorizedSession(
  request: import("node:http").IncomingMessage,
  allowedRoles: UserRole[]
) {
  const session = verifySessionToken(getBearerToken(request));

  if (!session) {
    return { ok: false as const, status: 401, body: { error: "Unauthorized request" } };
  }

  if (!hasRole(session.role, allowedRoles)) {
    return { ok: false as const, status: 403, body: { error: "Forbidden for this role" } };
  }

  const user = await getUserById(session.userId);

  if (!user || user.status !== "active") {
    return { ok: false as const, status: 401, body: { error: "Session user is not active" } };
  }

  return { ok: true as const, session, user };
}

function requireWorkflowPermission(
  user: UserProfile,
  permission: WorkflowPermission
) {
  if (hasWorkflowPermission(user, permission)) {
    return null;
  }

  return {
    status: 403,
    body: {
      error: `Missing required permission: ${permission}`
    }
  };
}

function canManageClaimedPrescription(
  user: Pick<UserProfile, "role" | "username">,
  assignedPharmacistUsername?: string
) {
  if (user.role === "admin") {
    return true;
  }

  if (!assignedPharmacistUsername) {
    return true;
  }

  return assignedPharmacistUsername === user.username;
}

async function filterQueueForUser(user: UserProfile) {
  const queue = await getPharmacistQueue();

  if (user.role === "admin" || user.accessScope === "all") {
    return queue;
  }

  return queue.filter((item) => canAccessPatientData(user, item.patient.id));
}

async function filterAuditEntriesForUser(user: UserProfile) {
  const entries = await getAuditTrail();

  if (user.role === "admin" || user.accessScope === "all") {
    return entries;
  }

  const filtered = await Promise.all(
    entries.map(async (entry) => {
      if (entry.targetType === "queue") {
        return entry.actorId === user.username ? entry : null;
      }

      if (entry.targetType === "user") {
        return entry.targetId === user.id || entry.actorId === user.username ? entry : null;
      }

      const prescription = await getPrescription(entry.targetId);

      if (!prescription) {
        return null;
      }

      return canAccessPatientData(user, prescription.patientId) ? entry : null;
    })
  );

  return filtered.filter((entry): entry is NonNullable<typeof entry> => entry !== null);
}

function filterEventsForUser(user: UserProfile, events: DomainEvent[]) {
  if (user.role === "admin" || user.accessScope === "all") {
    return events;
  }

  return events.filter((event) => {
    if (event.aggregateType === "prescription") {
      return canAccessPatientData(user, event.payload.patientId);
    }

    return event.aggregateId === user.id;
  });
}

function filterNotificationsForUser(user: UserProfile, notifications: NotificationRecord[]) {
  if (user.role === "admin" || user.accessScope === "all") {
    return notifications;
  }

  return notifications.filter((notification) =>
    notification.recipientId === user.id || canAccessPatientData(user, notification.recipientId)
  );
}

const server = createServer(async (request, response) => {
  try {
    if (!request.url || !request.method) {
      sendJson(response, 400, { error: "Invalid request" });
      return;
    }

    if (request.method === "POST" && request.url === "/intake") {
      const body = await readBody<CreateIntakeSubmissionInput>(request);
      const validation = validateIntakeInput(body);

      if (!validation.success) {
        sendJson(response, 400, { errors: validation.errors });
        return;
      }

      const result = await createIntakeSubmission(validation.data);
      sendJson(response, 201, result);
      return;
    }

    if (request.method === "POST" && request.url === "/intake/provider") {
      const body = await readBody<CreatePrescriberIntakeSubmissionInput>(request);
      const validation = validatePrescriberIntakeInput(body);

      if (!validation.success) {
        sendJson(response, 400, { errors: validation.errors });
        return;
      }

      const result = await createPrescriberIntakeSubmission(validation.data);
      sendJson(response, 201, result);
      return;
    }

    if (request.method === "POST" && request.url === "/auth/login") {
      const body = await readBody<{ username?: string; password?: string }>(request);
      const user = await authenticateUser(body.username ?? "", body.password ?? "");

      if (!user) {
        sendJson(response, 401, { error: "Invalid credentials" });
        return;
      }

      if (!hasRole(user.role, ["pharmacist", "admin"])) {
        sendJson(response, 403, { error: "User is not authorized for internal workflows" });
        return;
      }

      const authenticatedAt = new Date().toISOString();
      await publishDomainEvent({
        eventType: "pharmacist.authenticated",
        aggregateType: "user",
        aggregateId: user.id,
        payload: {
          userId: user.id,
          username: user.username,
          role: user.role,
          authenticatedAt
        }
      });

      sendJson(response, 200, {
        token: createSessionToken({
          userId: user.id,
          username: user.username,
          displayName: user.displayName,
          role: user.role
        }),
        user
      });
      return;
    }

    if (request.method === "POST" && request.url === "/auth/accept-invitation") {
      const body = await readBody<InvitationAcceptanceInput>(request);

      if (!body.token || !body.password || body.password.length < 6) {
        sendJson(response, 400, { error: "Invitation token and password are required" });
        return;
      }

      const user = await acceptInvitation(body);

      if (!user) {
        sendJson(response, 400, { error: "Invitation is invalid or expired" });
        return;
      }

      const acceptedAt = new Date().toISOString();
      await publishDomainEvent({
        eventType: "user.invitation_accepted",
        aggregateType: "user",
        aggregateId: user.id,
        payload: {
          userId: user.id,
          username: user.username,
          acceptedAt
        }
      });
      await recordAuditEvent({
        actorId: user.username,
        actorRole: "user",
        action: "user.invitation_accepted",
        targetType: "user",
        targetId: user.id,
        details: {
          acceptedAt
        }
      });

      sendJson(response, 200, {
        token: createSessionToken({
          userId: user.id,
          username: user.username,
          displayName: user.displayName,
          role: user.role
        }),
        user
      });
      return;
    }

    if (request.method === "POST" && request.url === "/auth/request-password-reset") {
      const body = await readBody<PasswordResetRequestInput>(request);

      if (!body.username?.trim()) {
        sendJson(response, 400, { error: "Username is required" });
        return;
      }

      const result = await requestPasswordReset(body);
      if (result) {
        await publishDomainEvent({
          eventType: "user.password_reset_requested",
          aggregateType: "user",
          aggregateId: result.user.id,
          payload: {
            userId: result.user.id,
            username: result.user.username,
            resetUrl: result.resetUrl,
            requestedAt: new Date().toISOString()
          }
        });
      }
      sendJson(response, 200, {
        ok: true,
        expiresAt: result?.expiresAt ?? null
      });
      return;
    }

    if (request.method === "POST" && request.url === "/auth/reset-password") {
      const body = await readBody<PasswordResetInput>(request);

      if (!body.token || !body.password || body.password.length < 6) {
        sendJson(response, 400, { error: "Reset token and password are required" });
        return;
      }

      const user = await resetPassword(body);

      if (!user) {
        sendJson(response, 400, { error: "Password reset token is invalid or expired" });
        return;
      }

      const completedAt = new Date().toISOString();
      await publishDomainEvent({
        eventType: "user.password_reset_completed",
        aggregateType: "user",
        aggregateId: user.id,
        payload: {
          userId: user.id,
          username: user.username,
          completedAt
        }
      });
      await recordAuditEvent({
        actorId: user.username,
        actorRole: "user",
        action: "user.password_reset_completed",
        targetType: "user",
        targetId: user.id,
        details: {
          completedAt
        }
      });

      sendJson(response, 200, {
        token: createSessionToken({
          userId: user.id,
          username: user.username,
          displayName: user.displayName,
          role: user.role
        }),
        user
      });
      return;
    }

    if (request.method === "POST" && request.url === "/users") {
      const access = await requireAuthorizedSession(request, ["admin"]);
      if (!access.ok) {
        sendJson(response, access.status, access.body);
        return;
      }

      const permissionError = requireWorkflowPermission(access.user, "users:manage");
      if (permissionError) {
        sendJson(response, permissionError.status, permissionError.body);
        return;
      }

      const body = await readBody<CreateUserInput>(request);

      if (
        !body.username?.trim() ||
        !body.displayName?.trim() ||
        (body.role !== "admin" && body.role !== "pharmacist") ||
        !body.password ||
        body.password.length < 6
      ) {
        sendJson(response, 400, { error: "Invalid user payload" });
        return;
      }

      const user = await createUser(body);

      await publishDomainEvent({
        eventType: "user.created",
        aggregateType: "user",
        aggregateId: user.id,
        payload: {
          userId: user.id,
          username: user.username,
          role: user.role,
          createdAt: user.createdAt
        }
      });

      sendJson(response, 201, user);
      return;
    }

    if (request.method === "POST" && request.url === "/users/invite") {
      const access = await requireAuthorizedSession(request, ["admin"]);
      if (!access.ok) {
        sendJson(response, access.status, access.body);
        return;
      }

      const permissionError = requireWorkflowPermission(access.user, "users:manage");
      if (permissionError) {
        sendJson(response, permissionError.status, permissionError.body);
        return;
      }

      const body = await readBody<InviteUserInput>(request);

      if (
        !body.username?.trim() ||
        !body.displayName?.trim() ||
        (body.role !== "admin" && body.role !== "pharmacist")
      ) {
        sendJson(response, 400, { error: "Invalid invitation payload" });
        return;
      }

      const result = await inviteUser(body);
      await publishDomainEvent({
        eventType: "user.invited",
        aggregateType: "user",
        aggregateId: result.user.id,
        payload: {
          userId: result.user.id,
          username: result.user.username,
          role: result.user.role,
          inviteUrl: result.inviteUrl,
          invitedAt: result.user.invitedAt ?? result.user.createdAt
        }
      });
      sendJson(response, 201, result);
      return;
    }

    if (request.method === "POST" && request.url === "/notifications/retry") {
      const access = await requireAuthorizedSession(request, ["admin"]);
      if (!access.ok) {
        sendJson(response, access.status, access.body);
        return;
      }

      const permissionError = requireWorkflowPermission(access.user, "notifications:view");
      if (permissionError) {
        sendJson(response, permissionError.status, permissionError.body);
        return;
      }

      const retried = await retryNotifications();
      sendJson(response, 200, { retriedCount: retried.length, notifications: retried });
      return;
    }

    if (request.method === "POST" && request.url === "/operations/escalations/sweep") {
      const access = await requireAuthorizedSession(request, ["admin"]);
      if (!access.ok) {
        sendJson(response, access.status, access.body);
        return;
      }

      const permissionError = requireWorkflowPermission(access.user, "queue:view");
      if (permissionError) {
        sendJson(response, permissionError.status, permissionError.body);
        return;
      }

      const escalated = await runOperationalEscalationSweep(access.session.username);
      sendJson(response, 200, {
        staleEscalationCount: escalated.staleWorkflowEscalations.length,
        patientResponseReminderCount: escalated.patientResponseReminders.length,
        patientResponseEscalationCount: escalated.patientResponseEscalations.length,
        analyticsThresholdAlertCount: escalated.analyticsThresholdAlerts.length,
        staleEscalations: escalated.staleWorkflowEscalations,
        remindedPrescriptions: escalated.patientResponseReminders,
        responseEscalations: escalated.patientResponseEscalations,
        analyticsThresholdAlerts: escalated.analyticsThresholdAlerts
      });
      return;
    }

    const retryNotificationId = request.method === "POST" ? extractNotificationRetryId(request.url) : null;
    const readNotificationId = request.method === "POST" ? extractNotificationReadId(request.url) : null;
    const dismissNotificationId = request.method === "POST" ? extractNotificationDismissId(request.url) : null;

    if (request.method === "POST" && retryNotificationId) {
      const access = await requireAuthorizedSession(request, ["admin"]);
      if (!access.ok) {
        sendJson(response, access.status, access.body);
        return;
      }

      const permissionError = requireWorkflowPermission(access.user, "notifications:view");
      if (permissionError) {
        sendJson(response, permissionError.status, permissionError.body);
        return;
      }

      const retried = await retryNotifications(retryNotificationId);
      sendJson(response, 200, { retriedCount: retried.length, notifications: retried });
      return;
    }

    if (request.method === "POST" && readNotificationId) {
      const access = await requireAuthorizedSession(request, ["pharmacist", "admin"]);
      if (!access.ok) {
        sendJson(response, access.status, access.body);
        return;
      }

      const permissionError = requireWorkflowPermission(access.user, "notifications:view");
      if (permissionError) {
        sendJson(response, permissionError.status, permissionError.body);
        return;
      }

      const visibleNotifications = filterNotificationsForUser(access.user, await listNotifications());
      const visibleNotification = visibleNotifications.find((notification) => notification.id === readNotificationId);

      if (!visibleNotification) {
        sendJson(response, 404, { error: "Notification not found" });
        return;
      }

      const notification = await markNotificationRead(readNotificationId);
      sendJson(response, 200, notification);
      return;
    }

    if (request.method === "POST" && dismissNotificationId) {
      const access = await requireAuthorizedSession(request, ["pharmacist", "admin"]);
      if (!access.ok) {
        sendJson(response, access.status, access.body);
        return;
      }

      const permissionError = requireWorkflowPermission(access.user, "notifications:view");
      if (permissionError) {
        sendJson(response, permissionError.status, permissionError.body);
        return;
      }

      const visibleNotifications = filterNotificationsForUser(access.user, await listNotifications());
      const visibleNotification = visibleNotifications.find((notification) => notification.id === dismissNotificationId);

      if (!visibleNotification) {
        sendJson(response, 404, { error: "Notification not found" });
        return;
      }

      const notification = await dismissNotification(dismissNotificationId);
      sendJson(response, 200, notification);
      return;
    }

    const inviteUserId = request.method === "POST" ? extractUserInviteId(request.url) : null;

    if (request.method === "POST" && inviteUserId) {
      const access = await requireAuthorizedSession(request, ["admin"]);
      if (!access.ok) {
        sendJson(response, access.status, access.body);
        return;
      }

      const permissionError = requireWorkflowPermission(access.user, "users:manage");
      if (permissionError) {
        sendJson(response, permissionError.status, permissionError.body);
        return;
      }

      const result = await regenerateInvitationForUser(inviteUserId);

      if (!result) {
        sendJson(response, 404, { error: "User not found" });
        return;
      }

      await publishDomainEvent({
        eventType: "user.invited",
        aggregateType: "user",
        aggregateId: result.user.id,
        payload: {
          userId: result.user.id,
          username: result.user.username,
          role: result.user.role,
          inviteUrl: result.inviteUrl,
          invitedAt: result.user.invitedAt ?? result.user.createdAt
        }
      });

      sendJson(response, 200, result);
      return;
    }

    const passwordResetUserId = request.method === "POST" ? extractUserPasswordResetId(request.url) : null;

    if (request.method === "POST" && passwordResetUserId) {
      const access = await requireAuthorizedSession(request, ["admin"]);
      if (!access.ok) {
        sendJson(response, access.status, access.body);
        return;
      }

      const permissionError = requireWorkflowPermission(access.user, "users:manage");
      if (permissionError) {
        sendJson(response, permissionError.status, permissionError.body);
        return;
      }

      const result = await createPasswordResetForUser(passwordResetUserId);

      if (!result) {
        sendJson(response, 404, { error: "User not found" });
        return;
      }

      await publishDomainEvent({
        eventType: "user.password_reset_requested",
        aggregateType: "user",
        aggregateId: result.user.id,
        payload: {
          userId: result.user.id,
          username: result.user.username,
          resetUrl: result.resetUrl,
          requestedAt: new Date().toISOString()
        }
      });

      sendJson(response, 200, result);
      return;
    }

    const inviteRevokeUserId = request.method === "POST" ? extractUserInviteRevokeId(request.url) : null;

    if (request.method === "POST" && inviteRevokeUserId) {
      const access = await requireAuthorizedSession(request, ["admin"]);
      if (!access.ok) {
        sendJson(response, access.status, access.body);
        return;
      }

      const permissionError = requireWorkflowPermission(access.user, "users:manage");
      if (permissionError) {
        sendJson(response, permissionError.status, permissionError.body);
        return;
      }

      const user = await revokeUserToken(inviteRevokeUserId, "invitation");

      if (!user) {
        sendJson(response, 404, { error: "User not found" });
        return;
      }

      sendJson(response, 200, user);
      return;
    }

    const passwordResetRevokeUserId =
      request.method === "POST" ? extractUserPasswordResetRevokeId(request.url) : null;

    if (request.method === "POST" && passwordResetRevokeUserId) {
      const access = await requireAuthorizedSession(request, ["admin"]);
      if (!access.ok) {
        sendJson(response, access.status, access.body);
        return;
      }

      const permissionError = requireWorkflowPermission(access.user, "users:manage");
      if (permissionError) {
        sendJson(response, permissionError.status, permissionError.body);
        return;
      }

      const user = await revokeUserToken(passwordResetRevokeUserId, "password_reset");

      if (!user) {
        sendJson(response, 404, { error: "User not found" });
        return;
      }

      sendJson(response, 200, user);
      return;
    }

    const webhookChannel = request.method === "POST" ? extractNotificationWebhookChannel(request.url) : null;
    const prescriptionHandoffAcknowledgementId =
      request.method === "POST" ? extractPrescriptionHandoffAcknowledgementId(request.url) : null;
    const prescriptionPatientResponseId =
      request.method === "POST" ? extractPrescriptionPatientResponseId(request.url) : null;
    const prescriptionRefillRequestId =
      request.method === "POST" ? extractPrescriptionRefillRequestId(request.url) : null;
    const prescriptionRefillReviewId =
      request.method === "POST" ? extractPrescriptionRefillReviewId(request.url) : null;
    const prescriptionShipmentProgressId =
      request.method === "POST" ? extractPrescriptionShipmentProgressId(request.url) : null;
    const prescriptionNotificationPreferencesId =
      request.method === "POST" ? extractPrescriptionNotificationPreferencesId(request.url) : null;
    const prescriptionOutreachId =
      request.method === "POST" ? extractPrescriptionOutreachId(request.url) : null;
    const prescriptionPayerOutreachId =
      request.method === "POST" ? extractPrescriptionPayerOutreachId(request.url) : null;
    const prescriptionInsuranceResolutionId =
      request.method === "POST" ? extractPrescriptionInsuranceResolutionId(request.url) : null;
    const prescriptionPrescriberOutreachId =
      request.method === "POST" ? extractPrescriptionPrescriberOutreachId(request.url) : null;
    const prescriptionPrescriberResolutionId =
      request.method === "POST" ? extractPrescriptionPrescriberResolutionId(request.url) : null;
    const prescriptionSupplierOutreachId =
      request.method === "POST" ? extractPrescriptionSupplierOutreachId(request.url) : null;
    const prescriptionInventoryResolutionId =
      request.method === "POST" ? extractPrescriptionInventoryResolutionId(request.url) : null;
    const prescriptionSchedulingOutreachId =
      request.method === "POST" ? extractPrescriptionSchedulingOutreachId(request.url) : null;
    const prescriptionSchedulingFulfillmentResolutionId =
      request.method === "POST" ? extractPrescriptionSchedulingFulfillmentResolutionId(request.url) : null;
    const prescriptionCarrierOutreachId =
      request.method === "POST" ? extractPrescriptionCarrierOutreachId(request.url) : null;
    const prescriptionShipmentResolutionId =
      request.method === "POST" ? extractPrescriptionShipmentResolutionId(request.url) : null;
    const prescriptionOutreachResolutionId =
      request.method === "POST" ? extractPrescriptionOutreachResolutionId(request.url) : null;

    if (request.method === "POST" && request.url === "/patient-prescriptions/lookup") {
      const body = await readBody(request);
      const validation = validatePatientPrescriptionLookup(body);

      if (!validation.success) {
        sendJson(response, 400, { errors: validation.errors });
        return;
      }

      try {
        const statusView = await lookupPatientPrescriptionStatus(
          validation.data.prescriptionId,
          validation.data.dateOfBirth
        );

        if (!statusView) {
          sendJson(response, 404, { error: "Prescription not found" });
          return;
        }

        sendJson(response, 200, statusView);
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unable to look up prescription";
        sendJson(response, 400, { error: message });
      }

      return;
    }

    if (request.method === "POST" && request.url === "/provider-prescriptions/lookup") {
      const body = await readBody<{ token?: string }>(request);

      if (!body.token?.trim()) {
        sendJson(response, 400, { error: "Provider status token is required." });
        return;
      }

      try {
        const statusView = await lookupProviderPrescriptionStatus(body.token.trim());

        if (!statusView) {
          sendJson(response, 404, { error: "Prescription not found" });
          return;
        }

        sendJson(response, 200, statusView);
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unable to look up provider prescription";
        sendJson(response, 401, { error: message });
      }

      return;
    }

    if (request.method === "POST" && request.url === "/provider-prescriptions/respond") {
      const body = await readBody<{ token?: string; message?: string }>(request);

      if (!body.token?.trim()) {
        sendJson(response, 400, { error: "Provider status token is required." });
        return;
      }

      const validation = validatePatientResponse({ message: body.message });

      if (!validation.success) {
        sendJson(response, 400, { errors: validation.errors });
        return;
      }

      try {
        const prescription = await submitProviderResponse(body.token.trim(), validation.data);

        if (!prescription) {
          sendJson(response, 404, { error: "Prescription not found" });
          return;
        }

        sendJson(response, 200, prescription);
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unable to submit provider response";
        sendJson(response, 401, { error: message });
      }

      return;
    }

    if (request.method === "POST" && prescriptionHandoffAcknowledgementId) {
      const access = await requireAuthorizedSession(request, ["pharmacist", "admin"]);
      if (!access.ok) {
        sendJson(response, access.status, access.body);
        return;
      }

      const permissionError = requireWorkflowPermission(access.user, "queue:view");
      if (permissionError) {
        sendJson(response, permissionError.status, permissionError.body);
        return;
      }

      const current = await getPrescription(prescriptionHandoffAcknowledgementId);

      if (!current) {
        sendJson(response, 404, { error: "Prescription not found" });
        return;
      }

      if (!canAccessPatientData(access.user, current.patientId)) {
        sendJson(response, 403, { error: "Prescription is outside this user's data scope" });
        return;
      }

      if (
        access.user.role !== "admin" &&
        current.assignedPharmacistUsername &&
        current.assignedPharmacistUsername !== access.session.username
      ) {
        sendJson(response, 403, {
          error: `Prescription is currently assigned to ${current.assignedPharmacistUsername}. Only that pharmacist or an admin can acknowledge its handoff.`
        });
        return;
      }

      try {
        const prescription = await acknowledgePrescriptionHandoff(
          prescriptionHandoffAcknowledgementId,
          access.session.username,
          access.user.role
        );

        if (!prescription) {
          sendJson(response, 404, { error: "Prescription not found" });
          return;
        }

        sendJson(response, 200, prescription);
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unable to acknowledge handoff";
        sendJson(response, 400, { error: message });
      }

      return;
    }

    if (request.method === "POST" && prescriptionPatientResponseId) {
      const current = await getPrescription(prescriptionPatientResponseId);

      if (!current) {
        sendJson(response, 404, { error: "Prescription not found" });
        return;
      }

      const body = await readBody(request);
      const validation = validatePatientResponse(body);

      if (!validation.success) {
        sendJson(response, 400, { errors: validation.errors });
        return;
      }

      try {
        const prescription = await recordPatientResponse(
          prescriptionPatientResponseId,
          validation.data.message
        );

        if (!prescription) {
          sendJson(response, 404, { error: "Prescription not found" });
          return;
        }

        sendJson(response, 200, prescription);
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unable to record patient response";
        sendJson(response, 400, { error: message });
      }

      return;
    }

    if (request.method === "POST" && prescriptionRefillRequestId) {
      const current = await getPrescription(prescriptionRefillRequestId);

      if (!current) {
        sendJson(response, 404, { error: "Prescription not found" });
        return;
      }

      const body = await readBody(request);
      const validation = validateRefillRequest(body);

      if (!validation.success) {
        sendJson(response, 400, { errors: validation.errors });
        return;
      }

      try {
        const prescription = await requestRefillForPrescription(
          prescriptionRefillRequestId,
          validation.data
        );

        if (!prescription) {
          sendJson(response, 404, { error: "Prescription not found" });
          return;
        }

        sendJson(response, 200, prescription);
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unable to request a refill";
        sendJson(response, 400, { error: message });
      }

      return;
    }

    if (request.method === "POST" && prescriptionRefillReviewId) {
      const access = await requireAuthorizedSession(request, ["pharmacist", "admin"]);
      if (!access.ok) {
        sendJson(response, access.status, access.body);
        return;
      }

      const permissionError = requireWorkflowPermission(access.user, "queue:view");
      if (permissionError) {
        sendJson(response, permissionError.status, permissionError.body);
        return;
      }

      const current = await getPrescription(prescriptionRefillReviewId);

      if (!current) {
        sendJson(response, 404, { error: "Prescription not found" });
        return;
      }

      if (!canAccessPatientData(access.user, current.patientId)) {
        sendJson(response, 403, { error: "Prescription is outside this user's data scope" });
        return;
      }

      if (!canManageClaimedPrescription(access.user, current.assignedPharmacistUsername)) {
        sendJson(response, 403, {
          error: `Prescription is currently assigned to ${current.assignedPharmacistUsername}. Only that pharmacist or an admin can review its refill request.`
        });
        return;
      }

      try {
        const prescription = await reviewRefillRequest(
          prescriptionRefillReviewId,
          access.session.username,
          access.user.role
        );

        if (!prescription) {
          sendJson(response, 404, { error: "Prescription not found" });
          return;
        }

        sendJson(response, 200, prescription);
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unable to review refill request";
        sendJson(response, 400, { error: message });
      }

      return;
    }

    if (request.method === "POST" && prescriptionShipmentProgressId) {
      const access = await requireAuthorizedSession(request, ["pharmacist", "admin"]);
      if (!access.ok) {
        sendJson(response, access.status, access.body);
        return;
      }

      const permissionError = requireWorkflowPermission(access.user, "prescription:status:update");
      if (permissionError) {
        sendJson(response, permissionError.status, permissionError.body);
        return;
      }

      const current = await getPrescription(prescriptionShipmentProgressId);

      if (!current) {
        sendJson(response, 404, { error: "Prescription not found" });
        return;
      }

      if (!canAccessPatientData(access.user, current.patientId)) {
        sendJson(response, 403, { error: "Prescription is outside this user's data scope" });
        return;
      }

      if (!canManageClaimedPrescription(access.user, current.assignedPharmacistUsername)) {
        sendJson(response, 403, {
          error: `Prescription is currently assigned to ${current.assignedPharmacistUsername}. Only that pharmacist or an admin can update shipment progress.`
        });
        return;
      }

      const body = await readBody(request);
      const validation = validateShipmentProgressUpdate(body);

      if (!validation.success) {
        sendJson(response, 400, { errors: validation.errors });
        return;
      }

      try {
        const prescription = await updateShipmentProgressForPrescription(
          prescriptionShipmentProgressId,
          access.session.username,
          access.user.role,
          validation.data
        );

        if (!prescription) {
          sendJson(response, 404, { error: "Prescription not found" });
          return;
        }

        sendJson(response, 200, prescription);
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unable to update shipment progress";
        sendJson(response, 400, { error: message });
      }

      return;
    }

    if (request.method === "POST" && prescriptionNotificationPreferencesId) {
      const current = await getPrescription(prescriptionNotificationPreferencesId);

      if (!current) {
        sendJson(response, 404, { error: "Prescription not found" });
        return;
      }

      const body = await readBody(request);
      const validation = validatePatientNotificationPreferences(body);

      if (!validation.success) {
        sendJson(response, 400, { errors: validation.errors });
        return;
      }

      try {
        const patient = await updatePrescriptionNotificationPreferences(
          prescriptionNotificationPreferencesId,
          validation.data
        );

        if (!patient) {
          sendJson(response, 404, { error: "Prescription not found" });
          return;
        }

        sendJson(response, 200, patient);
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Unable to update notification preferences";
        sendJson(response, 400, { error: message });
      }

      return;
    }

    if (request.method === "POST" && prescriptionOutreachId) {
      const access = await requireAuthorizedSession(request, ["pharmacist", "admin"]);
      if (!access.ok) {
        sendJson(response, access.status, access.body);
        return;
      }

      const permissionError = requireWorkflowPermission(access.user, "queue:view");
      if (permissionError) {
        sendJson(response, permissionError.status, permissionError.body);
        return;
      }

      const current = await getPrescription(prescriptionOutreachId);

      if (!current) {
        sendJson(response, 404, { error: "Prescription not found" });
        return;
      }

      if (!canAccessPatientData(access.user, current.patientId)) {
        sendJson(response, 403, { error: "Prescription is outside this user's data scope" });
        return;
      }

      const body = await readBody(request);
      const validation = validateOutreachAttempt(body);

      if (!validation.success) {
        sendJson(response, 400, { errors: validation.errors });
        return;
      }

      const prescription = await logOutreachAttempt(
        prescriptionOutreachId,
        access.session.username,
        access.user.role,
        validation.data
      );
      sendJson(response, 200, prescription);
      return;
    }

    if (request.method === "POST" && prescriptionPayerOutreachId) {
      const access = await requireAuthorizedSession(request, ["pharmacist", "admin"]);
      if (!access.ok) {
        sendJson(response, access.status, access.body);
        return;
      }

      const permissionError = requireWorkflowPermission(access.user, "queue:view");
      if (permissionError) {
        sendJson(response, permissionError.status, permissionError.body);
        return;
      }

      const current = await getPrescription(prescriptionPayerOutreachId);

      if (!current) {
        sendJson(response, 404, { error: "Prescription not found" });
        return;
      }

      if (!canAccessPatientData(access.user, current.patientId)) {
        sendJson(response, 403, { error: "Prescription is outside this user's data scope" });
        return;
      }

      const body = await readBody(request);
      const validation = validatePayerOutreachAttempt(body);

      if (!validation.success) {
        sendJson(response, 400, { errors: validation.errors });
        return;
      }

      const prescription = await logPayerOutreachAttempt(
        prescriptionPayerOutreachId,
        access.session.username,
        access.user.role,
        validation.data
      );
      sendJson(response, 200, prescription);
      return;
    }

    if (request.method === "POST" && prescriptionInsuranceResolutionId) {
      const access = await requireAuthorizedSession(request, ["pharmacist", "admin"]);
      if (!access.ok) {
        sendJson(response, access.status, access.body);
        return;
      }

      const permissionError = requireWorkflowPermission(access.user, "queue:view");
      if (permissionError) {
        sendJson(response, permissionError.status, permissionError.body);
        return;
      }

      const current = await getPrescription(prescriptionInsuranceResolutionId);

      if (!current) {
        sendJson(response, 404, { error: "Prescription not found" });
        return;
      }

      if (!canAccessPatientData(access.user, current.patientId)) {
        sendJson(response, 403, { error: "Prescription is outside this user's data scope" });
        return;
      }

      const body = await readBody(request);
      const validation = validateInsuranceResolution(body);

      if (!validation.success) {
        sendJson(response, 400, { errors: validation.errors });
        return;
      }

      const prescription = await resolveInsuranceWorkflow(
        prescriptionInsuranceResolutionId,
        access.session.username,
        access.user.role,
        validation.data
      );
      sendJson(response, 200, prescription);
      return;
    }

    if (request.method === "POST" && prescriptionPrescriberOutreachId) {
      const access = await requireAuthorizedSession(request, ["pharmacist", "admin"]);
      if (!access.ok) {
        sendJson(response, access.status, access.body);
        return;
      }

      const permissionError = requireWorkflowPermission(access.user, "queue:view");
      if (permissionError) {
        sendJson(response, permissionError.status, permissionError.body);
        return;
      }

      const current = await getPrescription(prescriptionPrescriberOutreachId);

      if (!current) {
        sendJson(response, 404, { error: "Prescription not found" });
        return;
      }

      if (!canAccessPatientData(access.user, current.patientId)) {
        sendJson(response, 403, { error: "Prescription is outside this user's data scope" });
        return;
      }

      const body = await readBody(request);
      const validation = validatePrescriberOutreachAttempt(body);

      if (!validation.success) {
        sendJson(response, 400, { errors: validation.errors });
        return;
      }

      const prescription = await logPrescriberOutreachAttempt(
        prescriptionPrescriberOutreachId,
        access.session.username,
        access.user.role,
        validation.data
      );
      sendJson(response, 200, prescription);
      return;
    }

    if (request.method === "POST" && prescriptionPrescriberResolutionId) {
      const access = await requireAuthorizedSession(request, ["pharmacist", "admin"]);
      if (!access.ok) {
        sendJson(response, access.status, access.body);
        return;
      }

      const permissionError = requireWorkflowPermission(access.user, "queue:view");
      if (permissionError) {
        sendJson(response, permissionError.status, permissionError.body);
        return;
      }

      const current = await getPrescription(prescriptionPrescriberResolutionId);

      if (!current) {
        sendJson(response, 404, { error: "Prescription not found" });
        return;
      }

      if (!canAccessPatientData(access.user, current.patientId)) {
        sendJson(response, 403, { error: "Prescription is outside this user's data scope" });
        return;
      }

      const body = await readBody(request);
      const validation = validatePrescriberResolution(body);

      if (!validation.success) {
        sendJson(response, 400, { errors: validation.errors });
        return;
      }

      const prescription = await resolvePrescriberWorkflow(
        prescriptionPrescriberResolutionId,
        access.session.username,
        access.user.role,
        validation.data
      );
      sendJson(response, 200, prescription);
      return;
    }

    if (request.method === "POST" && prescriptionSupplierOutreachId) {
      const access = await requireAuthorizedSession(request, ["pharmacist", "admin"]);
      if (!access.ok) {
        sendJson(response, access.status, access.body);
        return;
      }

      const permissionError = requireWorkflowPermission(access.user, "queue:view");
      if (permissionError) {
        sendJson(response, permissionError.status, permissionError.body);
        return;
      }

      const current = await getPrescription(prescriptionSupplierOutreachId);
      if (!current) {
        sendJson(response, 404, { error: "Prescription not found" });
        return;
      }

      if (!canAccessPatientData(access.user, current.patientId)) {
        sendJson(response, 403, { error: "Prescription is outside this user's data scope" });
        return;
      }

      const body = await readBody(request);
      const validation = validateSupplierOutreachAttempt(body);
      if (!validation.success) {
        sendJson(response, 400, { errors: validation.errors });
        return;
      }

      const prescription = await logSupplierOutreachAttempt(
        prescriptionSupplierOutreachId,
        access.session.username,
        access.user.role,
        validation.data
      );
      sendJson(response, 200, prescription);
      return;
    }

    if (request.method === "POST" && prescriptionInventoryResolutionId) {
      const access = await requireAuthorizedSession(request, ["pharmacist", "admin"]);
      if (!access.ok) {
        sendJson(response, access.status, access.body);
        return;
      }

      const permissionError = requireWorkflowPermission(access.user, "queue:view");
      if (permissionError) {
        sendJson(response, permissionError.status, permissionError.body);
        return;
      }

      const current = await getPrescription(prescriptionInventoryResolutionId);
      if (!current) {
        sendJson(response, 404, { error: "Prescription not found" });
        return;
      }

      if (!canAccessPatientData(access.user, current.patientId)) {
        sendJson(response, 403, { error: "Prescription is outside this user's data scope" });
        return;
      }

      const body = await readBody(request);
      const validation = validateInventoryResolution(body);
      if (!validation.success) {
        sendJson(response, 400, { errors: validation.errors });
        return;
      }

      const prescription = await resolveInventoryWorkflow(
        prescriptionInventoryResolutionId,
        access.session.username,
        access.user.role,
        validation.data
      );
      sendJson(response, 200, prescription);
      return;
    }

    if (request.method === "POST" && prescriptionSchedulingOutreachId) {
      const access = await requireAuthorizedSession(request, ["pharmacist", "admin"]);
      if (!access.ok) {
        sendJson(response, access.status, access.body);
        return;
      }

      const permissionError = requireWorkflowPermission(access.user, "queue:view");
      if (permissionError) {
        sendJson(response, permissionError.status, permissionError.body);
        return;
      }

      const current = await getPrescription(prescriptionSchedulingOutreachId);
      if (!current) {
        sendJson(response, 404, { error: "Prescription not found" });
        return;
      }

      if (!canAccessPatientData(access.user, current.patientId)) {
        sendJson(response, 403, { error: "Prescription is outside this user's data scope" });
        return;
      }

      const body = await readBody(request);
      const validation = validateSchedulingOutreachAttempt(body);
      if (!validation.success) {
        sendJson(response, 400, { errors: validation.errors });
        return;
      }

      const prescription = await logSchedulingOutreachAttempt(
        prescriptionSchedulingOutreachId,
        access.session.username,
        access.user.role,
        validation.data
      );
      sendJson(response, 200, prescription);
      return;
    }

    if (request.method === "POST" && prescriptionSchedulingFulfillmentResolutionId) {
      const access = await requireAuthorizedSession(request, ["pharmacist", "admin"]);
      if (!access.ok) {
        sendJson(response, access.status, access.body);
        return;
      }

      const permissionError = requireWorkflowPermission(access.user, "queue:view");
      if (permissionError) {
        sendJson(response, permissionError.status, permissionError.body);
        return;
      }

      const current = await getPrescription(prescriptionSchedulingFulfillmentResolutionId);
      if (!current) {
        sendJson(response, 404, { error: "Prescription not found" });
        return;
      }

      if (!canAccessPatientData(access.user, current.patientId)) {
        sendJson(response, 403, { error: "Prescription is outside this user's data scope" });
        return;
      }

      const body = await readBody(request);
      const validation = validateSchedulingFulfillmentResolution(body);
      if (!validation.success) {
        sendJson(response, 400, { errors: validation.errors });
        return;
      }

      const prescription = await resolveSchedulingFulfillmentWorkflow(
        prescriptionSchedulingFulfillmentResolutionId,
        access.session.username,
        access.user.role,
        validation.data
      );
      sendJson(response, 200, prescription);
      return;
    }

    if (request.method === "POST" && prescriptionCarrierOutreachId) {
      const access = await requireAuthorizedSession(request, ["pharmacist", "admin"]);
      if (!access.ok) {
        sendJson(response, access.status, access.body);
        return;
      }

      const permissionError = requireWorkflowPermission(access.user, "queue:view");
      if (permissionError) {
        sendJson(response, permissionError.status, permissionError.body);
        return;
      }

      const current = await getPrescription(prescriptionCarrierOutreachId);
      if (!current) {
        sendJson(response, 404, { error: "Prescription not found" });
        return;
      }

      if (!canAccessPatientData(access.user, current.patientId)) {
        sendJson(response, 403, { error: "Prescription is outside this user's data scope" });
        return;
      }

      const body = await readBody(request);
      const validation = validateCarrierOutreachAttempt(body);
      if (!validation.success) {
        sendJson(response, 400, { errors: validation.errors });
        return;
      }

      const prescription = await logCarrierOutreachAttempt(
        prescriptionCarrierOutreachId,
        access.session.username,
        access.user.role,
        validation.data
      );
      sendJson(response, 200, prescription);
      return;
    }

    if (request.method === "POST" && prescriptionShipmentResolutionId) {
      const access = await requireAuthorizedSession(request, ["pharmacist", "admin"]);
      if (!access.ok) {
        sendJson(response, access.status, access.body);
        return;
      }

      const permissionError = requireWorkflowPermission(access.user, "queue:view");
      if (permissionError) {
        sendJson(response, permissionError.status, permissionError.body);
        return;
      }

      const current = await getPrescription(prescriptionShipmentResolutionId);
      if (!current) {
        sendJson(response, 404, { error: "Prescription not found" });
        return;
      }

      if (!canAccessPatientData(access.user, current.patientId)) {
        sendJson(response, 403, { error: "Prescription is outside this user's data scope" });
        return;
      }

      const body = await readBody(request);
      const validation = validateShipmentResolution(body);
      if (!validation.success) {
        sendJson(response, 400, { errors: validation.errors });
        return;
      }

      const prescription = await resolveShipmentWorkflow(
        prescriptionShipmentResolutionId,
        access.session.username,
        access.user.role,
        validation.data
      );
      sendJson(response, 200, prescription);
      return;
    }

    if (request.method === "POST" && prescriptionOutreachResolutionId) {
      const access = await requireAuthorizedSession(request, ["pharmacist", "admin"]);
      if (!access.ok) {
        sendJson(response, access.status, access.body);
        return;
      }

      const permissionError = requireWorkflowPermission(access.user, "queue:view");
      if (permissionError) {
        sendJson(response, permissionError.status, permissionError.body);
        return;
      }

      const current = await getPrescription(prescriptionOutreachResolutionId);

      if (!current) {
        sendJson(response, 404, { error: "Prescription not found" });
        return;
      }

      if (!canAccessPatientData(access.user, current.patientId)) {
        sendJson(response, 403, { error: "Prescription is outside this user's data scope" });
        return;
      }

      const body = await readBody(request);
      const validation = validateOutreachResolution(body);

      if (!validation.success) {
        sendJson(response, 400, { errors: validation.errors });
        return;
      }

      const prescription = await resolveOutreachWorkflow(
        prescriptionOutreachResolutionId,
        access.session.username,
        access.user.role,
        validation.data
      );
      sendJson(response, 200, prescription);
      return;
    }

    if (request.method === "POST" && webhookChannel) {
      if (
        appConfig.notificationWebhookSecret &&
        request.headers["x-notification-webhook-secret"] !== appConfig.notificationWebhookSecret
      ) {
        sendJson(response, 401, { error: "Invalid notification webhook secret" });
        return;
      }

      if (webhookChannel !== "email" && webhookChannel !== "sms" && webhookChannel !== "in_app") {
        sendJson(response, 400, { error: "Unsupported notification webhook channel" });
        return;
      }

      const body = await readBody<{
        notificationId?: string;
        providerMessageId?: string;
        status?: "sent" | "delivered" | "failed";
        error?: string;
        occurredAt?: string;
      }>(request);

      if (body.status !== "sent" && body.status !== "delivered" && body.status !== "failed") {
        sendJson(response, 400, { error: "Webhook status must be sent, delivered, or failed" });
        return;
      }

      const notification = await processNotificationWebhook({
        channel: webhookChannel,
        notificationId: body.notificationId,
        providerMessageId: body.providerMessageId,
        status: body.status,
        error: body.error,
        occurredAt: body.occurredAt
      });

      if (!notification) {
        sendJson(response, 404, { error: "Notification not found" });
        return;
      }

      sendJson(response, 200, notification);
      return;
    }

    if (request.method === "GET") {
      if (request.url.startsWith("/pharmacist/queue")) {
        const access = await requireAuthorizedSession(request, ["pharmacist", "admin"]);
        if (!access.ok) {
          sendJson(response, access.status, access.body);
          return;
        }

        const permissionError = requireWorkflowPermission(access.user, "queue:view");
        if (permissionError) {
          sendJson(response, permissionError.status, permissionError.body);
          return;
        }

        const status = parsePrescriptionStatus(extractQueueStatus(request.url));
        await recordQueueViewed(access.session.username, status);
        const queue = await filterQueueForUser(access.user);
        const filtered = status ? queue.filter((item) => item.prescription.status === status) : queue;
        sendJson(response, 200, filtered);
        return;
      }

      if (request.url.startsWith("/audit-log")) {
        const access = await requireAuthorizedSession(request, ["pharmacist", "admin"]);
        if (!access.ok) {
          sendJson(response, access.status, access.body);
          return;
        }

        const permissionError = requireWorkflowPermission(access.user, "audit:view");
        if (permissionError) {
          sendJson(response, permissionError.status, permissionError.body);
          return;
        }

        const entries = await filterAuditEntriesForUser(access.user);
        sendJson(response, 200, entries);
        return;
      }

      if (request.url.startsWith("/events")) {
        const access = await requireAuthorizedSession(request, ["pharmacist", "admin"]);
        if (!access.ok) {
          sendJson(response, access.status, access.body);
          return;
        }

        const permissionError = requireWorkflowPermission(access.user, "events:view");
        if (permissionError) {
          sendJson(response, permissionError.status, permissionError.body);
          return;
        }

        const events = await getRecentEvents();
        sendJson(response, 200, filterEventsForUser(access.user, events));
        return;
      }

      if (request.url === "/operations/settings") {
        const access = await requireAuthorizedSession(request, ["pharmacist", "admin"]);
        if (!access.ok) {
          sendJson(response, access.status, access.body);
          return;
        }

        const permissionError = requireWorkflowPermission(access.user, "queue:view");
        if (permissionError) {
          sendJson(response, permissionError.status, permissionError.body);
          return;
        }

        sendJson(response, 200, await getOperationalSettingsView());
        return;
      }

      if (request.url === "/operations/analytics/thresholds") {
        const access = await requireAuthorizedSession(request, ["admin"]);
        if (!access.ok) {
          sendJson(response, access.status, access.body);
          return;
        }

        sendJson(response, 200, await getOperationalAnalyticsThresholdView());
        return;
      }

      if (request.url.startsWith("/operations/analytics")) {
        const access = await requireAuthorizedSession(request, ["pharmacist", "admin"]);
        if (!access.ok) {
          sendJson(response, access.status, access.body);
          return;
        }

        const [queue, auditEntries, events] = await Promise.all([
          filterQueueForUser(access.user),
          filterAuditEntriesForUser(access.user),
          getRecentEvents()
        ]);
        const analytics = await getOperationalAnalytics({
          queue,
          auditEntries,
          events: filterEventsForUser(access.user, events)
        });

        sendJson(response, 200, analytics);
        return;
      }

      if (request.url.startsWith("/notifications")) {
        const access = await requireAuthorizedSession(request, ["pharmacist", "admin"]);
        if (!access.ok) {
          sendJson(response, access.status, access.body);
          return;
        }

        const permissionError = requireWorkflowPermission(access.user, "notifications:view");
        if (permissionError) {
          sendJson(response, permissionError.status, permissionError.body);
          return;
        }

        const notifications = await listNotifications();
        sendJson(response, 200, filterNotificationsForUser(access.user, notifications));
        return;
      }

      if (request.url === "/me") {
        const access = await requireAuthorizedSession(request, ["pharmacist", "admin"]);
        if (!access.ok) {
          sendJson(response, access.status, access.body);
          return;
        }

        sendJson(response, 200, access.user);
        return;
      }

      if (request.url.startsWith("/users")) {
        const access = await requireAuthorizedSession(request, ["admin"]);
        if (!access.ok) {
          sendJson(response, access.status, access.body);
          return;
        }

        const permissionError = requireWorkflowPermission(access.user, "users:manage");
        if (permissionError) {
          sendJson(response, permissionError.status, permissionError.body);
          return;
        }

        const users = await listUsers();
        sendJson(response, 200, users);
        return;
      }

      const prescriptionId = extractPrescriptionId(request.url);
      const prescriptionTimelineId = extractPrescriptionTimelineId(request.url);

      if (prescriptionTimelineId) {
        const payload = await buildPrescriptionStatusView(prescriptionTimelineId);

        if (!payload) {
          sendJson(response, 404, { error: "Prescription not found" });
          return;
        }

        sendJson(response, 200, payload);
        return;
      }

      if (prescriptionId) {
        const prescription = await getPrescriptionStatus(prescriptionId);

        if (!prescription) {
          sendJson(response, 404, { error: "Prescription not found" });
          return;
        }

        sendJson(response, 200, prescription);
        return;
      }
    }

    if (request.method === "PATCH") {
      if (request.url === "/operations/settings/workflow-policy") {
        const access = await requireAuthorizedSession(request, ["admin"]);
        if (!access.ok) {
          sendJson(response, access.status, access.body);
          return;
        }

        const body = await readBody<UpdateOperationalWorkflowPolicyInput>(request);
        const validation = validateOperationalWorkflowPolicy(body);

        if (!validation.success) {
          sendJson(response, 400, { errors: validation.errors });
          return;
        }

        const settings = await updateOperationalWorkflowPolicy(access.session.username, validation.data);
        await recordAuditEvent({
          actorId: access.session.username,
          actorRole: "admin",
          action: "operations.workflow_policy_updated",
          targetType: "settings",
          targetId: "operations",
          details: operationalExceptionFamilies.reduce<Record<string, string>>((summary, family) => {
            summary.defaultStageSlaHours = [
              settings.workflowPolicy.stageSlaHours.received,
              settings.workflowPolicy.stageSlaHours.underReview,
              settings.workflowPolicy.stageSlaHours.paymentPending,
              settings.workflowPolicy.stageSlaHours.readyForFulfillment
            ].join("/");
            summary.defaultEscalationPolicy = [
              settings.workflowPolicy.escalationPolicy.staleBlockedHours,
              settings.workflowPolicy.escalationPolicy.stalePausedHours
            ].join("/");
            summary.defaultPatientResponseAutomation = [
              settings.workflowPolicy.patientResponseAutomation.reminderIntervalHours,
              settings.workflowPolicy.patientResponseAutomation.escalationHours,
              settings.workflowPolicy.patientResponseAutomation.maxReminders
            ].join("/");
            summary[`familyPolicy_${family}`] = summarizeWorkflowFamilyPolicy(
              settings.workflowPolicy.familyPolicies[family]
            );
            return summary;
          }, {})
        });
        sendJson(response, 200, settings);
        return;
      }

      if (request.url === "/operations/analytics/thresholds") {
        const access = await requireAuthorizedSession(request, ["admin"]);
        if (!access.ok) {
          sendJson(response, access.status, access.body);
          return;
        }

        const body = await readBody<UpdateOperationalAnalyticsThresholdsInput>(request);
        const validation = validateOperationalAnalyticsThresholds(body);

        if (!validation.success) {
          sendJson(response, 400, { errors: validation.errors });
          return;
        }

        const settings = await updateOperationalAnalyticsThresholds(access.session.username, validation.data);
        await recordAuditEvent({
          actorId: access.session.username,
          actorRole: "admin",
          action: "operations.analytics_thresholds_updated",
          targetType: "settings",
          targetId: "operations",
          details: {
            blockedBacklogCount: String(settings.analyticsAlertThresholds.blockedBacklogCount),
            shipmentHealthMinimumOpenCount: String(
              settings.analyticsAlertThresholds.shipmentHealthMinimumOpenCount
            ),
            shipmentHealthSignals: settings.analyticsAlertThresholds.shipmentHealthSignals.join(","),
            ownerOverloadActiveCount: String(settings.analyticsAlertThresholds.ownerOverloadActiveCount),
            ownerOverloadBlockedCount: String(settings.analyticsAlertThresholds.ownerOverloadBlockedCount),
            ownerOverloadOverdueCount: String(settings.analyticsAlertThresholds.ownerOverloadOverdueCount),
            ownerOverloadPatientReplyCount: String(
              settings.analyticsAlertThresholds.ownerOverloadPatientReplyCount
            )
          }
        });
        sendJson(response, 200, settings);
        return;
      }

      const userStatusId = extractUserStatusId(request.url);

      if (userStatusId) {
        const access = await requireAuthorizedSession(request, ["admin"]);
        if (!access.ok) {
          sendJson(response, access.status, access.body);
          return;
        }

        const permissionError = requireWorkflowPermission(access.user, "users:manage");
        if (permissionError) {
          sendJson(response, permissionError.status, permissionError.body);
          return;
        }

        const body = await readBody<UpdateUserStatusInput>(request);

        if (body.status !== "invited" && body.status !== "active" && body.status !== "disabled") {
          sendJson(response, 400, { error: "Status must be invited, active, or disabled" });
          return;
        }

        const user = await updateUserStatus(userStatusId, body.status);

        if (!user) {
          sendJson(response, 404, { error: "User not found" });
          return;
        }

        sendJson(response, 200, user);
        return;
      }

      const userAccessId = extractUserAccessId(request.url);

      if (userAccessId) {
        const access = await requireAuthorizedSession(request, ["admin"]);
        if (!access.ok) {
          sendJson(response, access.status, access.body);
          return;
        }

        const permissionError = requireWorkflowPermission(access.user, "users:manage");
        if (permissionError) {
          sendJson(response, permissionError.status, permissionError.body);
          return;
        }

        const body = await readBody<UpdateUserAccessInput>(request);

        if (body.accessScope !== "all" && body.accessScope !== "assigned") {
          sendJson(response, 400, { error: "Access scope must be all or assigned" });
          return;
        }

        const user = await updateUserAccess(userAccessId, {
          accessScope: body.accessScope,
          assignedPatientIds: body.assignedPatientIds ?? [],
          workflowPermissions: body.workflowPermissions ?? []
        });

        if (!user) {
          sendJson(response, 404, { error: "User not found" });
          return;
        }

        sendJson(response, 200, user);
        return;
      }

      const prescriptionId = extractPrescriptionId(request.url);
      const prescriptionAssignmentId = extractPrescriptionAssignmentId(request.url);
      const prescriptionWorkflowStateId = extractPrescriptionWorkflowStateId(request.url);

      if (prescriptionId) {
        const access = await requireAuthorizedSession(request, ["pharmacist", "admin"]);
        if (!access.ok) {
          sendJson(response, access.status, access.body);
          return;
        }

        const permissionError = requireWorkflowPermission(access.user, "prescription:status:update");
        if (permissionError) {
          sendJson(response, permissionError.status, permissionError.body);
          return;
        }

        const current = await getPrescription(prescriptionId);

        if (!current) {
          sendJson(response, 404, { error: "Prescription not found" });
          return;
        }

        if (!canAccessPatientData(access.user, current.patientId)) {
          sendJson(response, 403, { error: "Prescription is outside this user's data scope" });
          return;
        }

        if (!canManageClaimedPrescription(access.user, current.assignedPharmacistUsername)) {
          sendJson(response, 403, {
            error: `Prescription is currently assigned to ${current.assignedPharmacistUsername}. Only that pharmacist or an admin can update its status.`
          });
          return;
        }

        const body = await readBody(request);
        const validation = validateStatusUpdate(body);

        if (!validation.success) {
          sendJson(response, 400, { errors: validation.errors });
          return;
        }

        const prescription = await movePrescriptionToStatus(
          prescriptionId,
          validation.data.status,
          access.session.username,
          validation.data.note,
          {
            shipmentCarrier: validation.data.shipmentCarrier,
            trackingNumber: validation.data.trackingNumber,
            estimatedDeliveryDate: validation.data.estimatedDeliveryDate
          }
        );

        if (!prescription) {
          sendJson(response, 404, { error: "Prescription not found" });
          return;
        }

        sendJson(response, 200, prescription);
        return;
      }

      if (prescriptionAssignmentId) {
        const access = await requireAuthorizedSession(request, ["pharmacist", "admin"]);
        if (!access.ok) {
          sendJson(response, access.status, access.body);
          return;
        }

        const permissionError = requireWorkflowPermission(access.user, "queue:view");
        if (permissionError) {
          sendJson(response, permissionError.status, permissionError.body);
          return;
        }

        const body = await readBody<{ assignedPharmacistUsername?: string | null; note?: string | null }>(request);
        let prescription;

        try {
          prescription = await assignPrescriptionOwner(
            prescriptionAssignmentId,
            access.session.username,
            body.assignedPharmacistUsername?.trim() || undefined,
            body.note?.trim() || undefined
          );
        } catch (error) {
          const message = error instanceof Error ? error.message : "Unable to assign prescription";
          sendJson(response, 400, { error: message });
          return;
        }

        if (!prescription) {
          sendJson(response, 404, { error: "Prescription not found" });
          return;
        }

        sendJson(response, 200, prescription);
        return;
      }

      if (prescriptionWorkflowStateId) {
        const access = await requireAuthorizedSession(request, ["pharmacist", "admin"]);
        if (!access.ok) {
          sendJson(response, access.status, access.body);
          return;
        }

        const permissionError = requireWorkflowPermission(access.user, "queue:view");
        if (permissionError) {
          sendJson(response, permissionError.status, permissionError.body);
          return;
        }

        const current = await getPrescription(prescriptionWorkflowStateId);

        if (!current) {
          sendJson(response, 404, { error: "Prescription not found" });
          return;
        }

        if (!canAccessPatientData(access.user, current.patientId)) {
          sendJson(response, 403, { error: "Prescription is outside this user's data scope" });
          return;
        }

        if (!canManageClaimedPrescription(access.user, current.assignedPharmacistUsername)) {
          sendJson(response, 403, {
            error: `Prescription is currently assigned to ${current.assignedPharmacistUsername}. Only that pharmacist or an admin can update its workflow state.`
          });
          return;
        }

        const body = await readBody(request);
        const validation = validateWorkflowUpdate(body);

        if (!validation.success) {
          sendJson(response, 400, { errors: validation.errors });
          return;
        }

        const prescription = await movePrescriptionToWorkflowState(
          prescriptionWorkflowStateId,
          validation.data.workflowState,
          access.session.username,
          access.user.role,
          {
            reason: validation.data.reason,
            insuranceIssueSubtype: validation.data.insuranceIssueSubtype,
            prescriberIssueSubtype: validation.data.prescriberIssueSubtype,
            inventoryIssueSubtype: validation.data.inventoryIssueSubtype,
            schedulingFulfillmentIssueSubtype: validation.data.schedulingFulfillmentIssueSubtype,
            shipmentIssueSubtype: validation.data.shipmentIssueSubtype,
            note: validation.data.note,
            snoozedUntil: validation.data.snoozedUntil
          }
        );

        if (!prescription) {
          sendJson(response, 404, { error: "Prescription not found" });
          return;
        }

        sendJson(response, 200, prescription);
        return;
      }
    }

    sendJson(response, 404, { error: "Route not found" });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected gateway error";
    sendJson(response, 500, { error: message });
  }
});

export async function startServer() {
  if (isPostgresEnabled()) {
    await ensurePostgresSchema();
  }

  if (server.listening) {
    return;
  }

  await new Promise<void>((resolve) => {
    server.listen(appConfig.apiPort, () => {
      console.log(`API gateway listening on http://localhost:${appConfig.apiPort}`);
      resolve();
    });
  });
}

export async function stopServer() {
  if (!server.listening) {
    return;
  }

  await new Promise<void>((resolve, reject) => {
    server.close((error) => {
      if (error) {
        reject(error);
        return;
      }

      resolve();
    });
  });
}

const isDirectRun = typeof require !== "undefined" && require.main === module;

if (isDirectRun) {
  startServer().catch((error) => {
    console.error("Failed to initialize API gateway", error);
    process.exit(1);
  });
}

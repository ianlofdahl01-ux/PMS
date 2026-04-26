import { appConfig } from "../../../packages/config/src";
import { createProviderAccessToken } from "../../../packages/config/src/auth";
import {
  buildPatientNotificationMessage,
  buildPatientResponseReminderMessage,
  buildPatientShipmentProgressMessage,
  buildPatientWorkflowMessage
} from "../../../packages/shared-contracts/src";
import type { DomainEvent, NotificationRecord } from "../../../packages/shared-contracts/src";
import type { PrescriptionWorkflowReason } from "../../../packages/shared-contracts/src";
import { getPatient } from "../../patient-service/src/service";
import { getPrescription } from "../../prescription-service/src/service";
import { getUserByUsername, listUsers } from "../../user-service/src/service";
import { readDomainEvents } from "../../event-service/src/repository";
import { appendNotification, readNotifications, updateNotification } from "./repository";

function buildNotificationId() {
  return `notif_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function buildProviderMessageId(channel: NotificationRecord["channel"]) {
  return `${channel}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function buildMessage(event: DomainEvent) {
  switch (event.eventType) {
    case "prescription.created":
      return buildPatientNotificationMessage(event);
    case "prescription.provider_received":
      return `The pharmacy received prescription ${event.payload.prescriptionId} from ${event.payload.prescriberName ?? "your office"}.`;
    case "prescription.status_changed":
      return buildPatientNotificationMessage(event);
    case "prescription.workflow_updated":
      return `Prescription ${event.payload.prescriptionId} workflow moved from ${event.payload.fromWorkflowState} to ${event.payload.toWorkflowState}.`;
    case "prescription.patient_responded":
      return `Patient responded for prescription ${event.payload.prescriptionId}. Message: ${event.payload.message}`;
    case "prescription.provider_responded":
      return `Provider responded for prescription ${event.payload.prescriptionId}. Message: ${event.payload.message}`;
    case "prescription.patient_response_reminder_sent":
      return buildPatientResponseReminderMessage(event.payload.prescriptionId);
    case "prescription.patient_response_escalated":
      return `Patient response request for prescription ${event.payload.prescriptionId} missed its response window and needs follow-up.`;
    case "prescription.escalated":
      return `Prescription ${event.payload.prescriptionId} is still ${event.payload.workflowState.replaceAll("_", " ")} and needs admin follow-up.`;
    case "prescription.reassigned":
      return `Prescription ${event.payload.prescriptionId} for ${event.payload.medicationName} was handed off from ${event.payload.previousOwner} to ${event.payload.nextOwner}. Note: ${event.payload.note}`;
    case "pharmacist.authenticated":
      return `User ${event.payload.username} authenticated successfully.`;
    case "user.created":
      return `User ${event.payload.username} was created with role ${event.payload.role}.`;
    case "user.invited":
      return `You're invited to Pharmacy MVP. Set your password here: ${event.payload.inviteUrl}`;
    case "user.password_reset_requested":
      return `Reset your Pharmacy MVP password here: ${event.payload.resetUrl}`;
    case "user.invitation_accepted":
      return `User ${event.payload.username} accepted their invitation.`;
    case "user.password_reset_completed":
      return `User ${event.payload.username} completed a password reset.`;
  }
}

function buildEscalationMessage(event: Extract<DomainEvent, { eventType: "prescription.workflow_updated" }>) {
  const reason = event.payload.reason ? ` Reason: ${event.payload.reason.replaceAll("_", " ")}.` : "";
  const note = event.payload.note ? ` Note: ${event.payload.note}` : "";
  return `Prescription ${event.payload.prescriptionId} moved into ${event.payload.toWorkflowState.replaceAll("_", " ")} and needs admin attention.${reason}${note}`;
}

function buildStaleEscalationMessage(event: Extract<DomainEvent, { eventType: "prescription.escalated" }>) {
  const reason = event.payload.reason ? ` Reason: ${event.payload.reason.replaceAll("_", " ")}.` : "";
  const note = event.payload.note ? ` Note: ${event.payload.note}` : "";
  const kind =
    event.payload.escalationKind === "stale_blocked"
      ? "Blocked work has been stale"
      : "Paused work has remained unattended";
  return `${kind} for prescription ${event.payload.prescriptionId}.${reason}${note}`;
}

function resolveRecipientId(event: DomainEvent) {
  switch (event.aggregateType) {
    case "prescription":
      return event.payload.patientId;
    case "user":
      return event.aggregateId;
  }
}

function isPrescriptionLifecycleEvent(
  event: DomainEvent
): event is Extract<DomainEvent, { eventType: "prescription.created" | "prescription.status_changed" }> {
  return event.eventType === "prescription.created" || event.eventType === "prescription.status_changed";
}

function isShipmentProgressEvent(
  event: DomainEvent
): event is Extract<DomainEvent, { eventType: "prescription.shipment_progress_updated" }> {
  return event.eventType === "prescription.shipment_progress_updated";
}

function isProviderReceivedEvent(
  event: DomainEvent
): event is Extract<DomainEvent, { eventType: "prescription.provider_received" }> {
  return event.eventType === "prescription.provider_received";
}

function isPatientFacingWorkflowEvent(
  event: DomainEvent
): event is Extract<DomainEvent, { eventType: "prescription.workflow_updated" }> {
  return Boolean(
    event.eventType === "prescription.workflow_updated" &&
      buildPatientWorkflowMessage({
        workflowState: event.payload.toWorkflowState,
        reason: event.payload.reason as PrescriptionWorkflowReason | undefined,
        prescriptionId: event.payload.prescriptionId
      })
  );
}

function isProviderWorkflowQuestionEvent(
  event: DomainEvent
): event is Extract<DomainEvent, { eventType: "prescription.workflow_updated" }> {
  return event.eventType === "prescription.workflow_updated" && event.payload.reason === "provider_question";
}

function isPrescriberResolutionEvent(
  event: DomainEvent
): event is Extract<DomainEvent, { eventType: "prescription.prescriber_resolved" }> {
  return event.eventType === "prescription.prescriber_resolved";
}

function isPrescriptionReassignmentEvent(
  event: DomainEvent
): event is Extract<DomainEvent, { eventType: "prescription.reassigned" }> {
  return event.eventType === "prescription.reassigned";
}

function isUserAccessEvent(
  event: DomainEvent
): event is Extract<DomainEvent, { eventType: "user.invited" | "user.password_reset_requested" }> {
  return event.eventType === "user.invited" || event.eventType === "user.password_reset_requested";
}

function isWorkflowEscalationEvent(
  event: DomainEvent
): event is Extract<DomainEvent, { eventType: "prescription.workflow_updated" }> {
  return event.eventType === "prescription.workflow_updated" && event.payload.toWorkflowState === "blocked";
}

function isPatientResponseEvent(
  event: DomainEvent
): event is Extract<DomainEvent, { eventType: "prescription.patient_responded" }> {
  return event.eventType === "prescription.patient_responded";
}

function isProviderResponseEvent(
  event: DomainEvent
): event is Extract<DomainEvent, { eventType: "prescription.provider_responded" }> {
  return event.eventType === "prescription.provider_responded";
}

function isPatientResponseReminderEvent(
  event: DomainEvent
): event is Extract<DomainEvent, { eventType: "prescription.patient_response_reminder_sent" }> {
  return event.eventType === "prescription.patient_response_reminder_sent";
}

function isPatientResponseEscalationEvent(
  event: DomainEvent
): event is Extract<DomainEvent, { eventType: "prescription.patient_response_escalated" }> {
  return event.eventType === "prescription.patient_response_escalated";
}

function isStaleEscalationEvent(
  event: DomainEvent
): event is Extract<DomainEvent, { eventType: "prescription.escalated" }> {
  return event.eventType === "prescription.escalated";
}

function looksLikeEmail(value: string) {
  return value.includes("@");
}

function shouldSendPatientChannel(
  patient: Awaited<ReturnType<typeof getPatient>> | null,
  channel: "email" | "sms"
) {
  if (!patient) {
    return false;
  }

  return channel === "email"
    ? patient.notificationPreferences.emailEnabled
    : patient.notificationPreferences.smsEnabled;
}

function resolveProviderNotificationAddress(event: Extract<DomainEvent, { eventType: "prescription.provider_received" }>) {
  const email = event.payload.prescriberEmail?.trim().toLowerCase();

  if (email && looksLikeEmail(email)) {
    return email;
  }

  return undefined;
}

function resolvePrescriptionProviderContact(prescription: Awaited<ReturnType<typeof getPrescription>>) {
  if (prescription?.sourceMetadata?.originatorRole !== "prescriber") {
    return null;
  }

  const email =
    prescription.sourceMetadata.prescriber?.email?.trim().toLowerCase() ||
    prescription.sourceMetadata.prescriber?.ehrMailbox?.trim().toLowerCase();

  if (!email || !looksLikeEmail(email)) {
    return null;
  }

  return {
    recipientAddress: email,
    recipientId: `provider:${email}`,
    prescriberName: prescription.sourceMetadata.prescriber?.prescriberName,
    practiceName: prescription.sourceMetadata.prescriber?.practiceName
  };
}

function buildProviderStatusUrl(prescriptionId: string, recipientAddress: string) {
  const token = createProviderAccessToken({
    prescriptionId,
    recipientAddress
  });
  return `${appConfig.webBaseUrl.replace(/\/$/, "")}/provider/status?token=${encodeURIComponent(token)}`;
}

function buildProviderReceiptMessage(input: {
  prescriptionId: string;
  medicationName?: string;
  prescriberName?: string;
  practiceName?: string;
  statusUrl: string;
}) {
  const sourceName = input.prescriberName ?? "your office";
  const practice = input.practiceName ? ` at ${input.practiceName}` : "";
  const medication = input.medicationName ? ` for ${input.medicationName}` : "";
  return `The pharmacy received prescription ${input.prescriptionId}${medication} from ${sourceName}${practice}. We'll send another update if we need clarification. Review status here: ${input.statusUrl}`;
}

function buildProviderClarificationMessage(input: {
  prescriptionId: string;
  medicationName?: string;
  prescriberName?: string;
  practiceName?: string;
  note?: string;
  issueSubtype?: string;
  statusUrl: string;
}) {
  const medication = input.medicationName ? ` for ${input.medicationName}` : "";
  const issueSubtype = input.issueSubtype ? ` Issue: ${input.issueSubtype.replaceAll("_", " ")}.` : "";
  const note = input.note ? ` Note: ${input.note}` : "";
  const sourceName = input.prescriberName ?? "your office";
  const practice = input.practiceName ? ` at ${input.practiceName}` : "";
  return `The pharmacy needs prescriber follow-up on prescription ${input.prescriptionId}${medication} from ${sourceName}${practice}.${issueSubtype}${note} Review status here: ${input.statusUrl}`.trim();
}

function buildProviderResolutionUpdateMessage(input: {
  prescriptionId: string;
  medicationName?: string;
  prescriberName?: string;
  practiceName?: string;
  resolution: string;
  note?: string;
  statusUrl: string;
  reviewedProviderReply?: boolean;
  nextStep?: string;
}) {
  const medication = input.medicationName ? ` for ${input.medicationName}` : "";
  const sourceName = input.prescriberName ?? "your office";
  const practice = input.practiceName ? ` at ${input.practiceName}` : "";
  const note = input.note ? ` Note: ${input.note}` : "";
  const nextStep = input.nextStep ? ` Next step: ${input.nextStep}` : "";

  if (input.reviewedProviderReply) {
    return `The pharmacy reviewed your recent update for prescription ${input.prescriptionId}${medication} from ${sourceName}${practice}. Outcome: ${input.resolution.replaceAll("_", " ")}.${note}${nextStep} Review status here: ${input.statusUrl}`;
  }

  return `The pharmacy recorded a prescriber update for prescription ${input.prescriptionId}${medication} from ${sourceName}${practice}. Outcome: ${input.resolution.replaceAll("_", " ")}.${note}${nextStep} Review status here: ${input.statusUrl}`;
}

function buildInternalProviderResponseMessage(input: {
  prescriptionId: string;
  medicationName?: string;
  recipientAddress: string;
  message: string;
}) {
  const medication = input.medicationName ? ` for ${input.medicationName}` : "";
  return `Provider responded for prescription ${input.prescriptionId}${medication} from ${input.recipientAddress}. Message: ${input.message}`;
}

async function hasProviderReplyBeforeResolution(
  event: Extract<DomainEvent, { eventType: "prescription.prescriber_resolved" }>
) {
  const events = await readDomainEvents();

  return events.some(
    (
      candidate
    ): candidate is Extract<DomainEvent, { eventType: "prescription.provider_responded" }> =>
      candidate.aggregateId === event.aggregateId &&
      candidate.eventType === "prescription.provider_responded" &&
      Date.parse(candidate.payload.respondedAt) <= Date.parse(event.payload.resolvedAt)
  );
}

function buildProviderNextStepMessage(prescription: Awaited<ReturnType<typeof getPrescription>>) {
  if (!prescription) {
    return undefined;
  }

  if (prescription.workflowStateReason) {
    if (prescription.workflowStateReason === "provider_question") {
      return "The pharmacy team is still waiting on one more prescriber-side detail before the prescription can continue.";
    }

    return `The pharmacy team is now working through ${prescription.workflowStateReason.replaceAll(
      "_",
      " "
    )} before the prescription can keep moving.`;
  }

  switch (prescription.status) {
    case "received":
    case "under_review":
      return "The pharmacy team can continue pharmacist review and move the prescription toward the next step.";
    case "payment_pending":
      return "The prescription is moving into payment or coverage confirmation.";
    case "ready_for_fulfillment":
      return "The prescription is ready to move into fulfillment preparation.";
    case "shipped":
      return "The prescription has already moved through fulfillment and shipment.";
  }
}

async function deliverNotification(notification: NotificationRecord) {
  switch (notification.channel) {
    case "in_app":
      return markDeliveryAccepted(notification, {
        provider: "in_app",
        providerMessageId: buildProviderMessageId(notification.channel),
        delivered: true
      });
    case "email":
      return deliverOutboundNotification(notification, {
        consoleProvider: "console-email",
        genericProvider: "generic-email",
        providerMode: appConfig.emailProviderMode,
        providerUrl: appConfig.emailProviderUrl,
        providerToken: appConfig.emailProviderToken,
        sender: appConfig.emailProviderFrom
      });
    case "sms":
      return deliverOutboundNotification(notification, {
        consoleProvider: "console-sms",
        genericProvider: "generic-sms",
        providerMode: appConfig.smsProviderMode,
        providerUrl: appConfig.smsProviderUrl,
        providerToken: appConfig.smsProviderToken,
        sender: appConfig.smsProviderFrom
      });
  }
}

function markDeliveryAccepted(
  notification: NotificationRecord,
  options: {
    provider: NotificationRecord["provider"];
    providerMessageId: string;
    delivered?: boolean;
  }
): NotificationRecord {
  const attemptedAt = new Date().toISOString();

  return {
    ...notification,
    status: options.delivered ? "delivered" : "sent",
    provider: options.provider,
    providerMessageId: options.providerMessageId,
    attemptCount: notification.attemptCount + 1,
    lastError: undefined,
    lastAttemptAt: attemptedAt,
    nextRetryAt: undefined,
    deliveredAt: options.delivered ? attemptedAt : notification.deliveredAt,
    updatedAt: attemptedAt
  };
}

function markDeliveryFailure(notification: NotificationRecord, message: string): NotificationRecord {
  const attemptedAt = new Date().toISOString();
  const attemptCount = notification.attemptCount + 1;
  const canRetry = attemptCount < notification.maxAttempts;

  return {
    ...notification,
    status: canRetry ? "pending" : "failed",
    attemptCount,
    lastError: message,
    lastAttemptAt: attemptedAt,
    nextRetryAt: canRetry
      ? new Date(Date.now() + appConfig.notificationRetryDelayMs).toISOString()
      : undefined,
    updatedAt: attemptedAt
  };
}

async function deliverOutboundNotification(
  notification: NotificationRecord,
  options: {
    consoleProvider: Extract<NotificationRecord["provider"], "console-email" | "console-sms">;
    genericProvider: Extract<NotificationRecord["provider"], "generic-email" | "generic-sms">;
    providerMode: string;
    providerUrl: string;
    providerToken: string;
    sender: string;
  }
) {
  if (options.providerMode === "generic") {
    if (!options.providerUrl) {
      throw new Error(`Missing provider URL for ${notification.channel} notifications`);
    }

    const response = await fetch(options.providerUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(options.providerToken ? { Authorization: `Bearer ${options.providerToken}` } : {})
      },
      body: JSON.stringify({
        notificationId: notification.id,
        eventId: notification.eventId,
        channel: notification.channel,
        to: notification.recipientAddress,
        from: options.sender,
        message: notification.message,
        recipientId: notification.recipientId
      })
    });

    if (!response.ok) {
      throw new Error(`${notification.channel} provider rejected request with ${response.status}`);
    }

    const text = await response.text();
    const payload = text ? (JSON.parse(text) as { providerMessageId?: string; status?: string }) : {};
    const delivered = payload.status === "delivered";

    return markDeliveryAccepted(notification, {
      provider: options.genericProvider,
      providerMessageId: payload.providerMessageId ?? buildProviderMessageId(notification.channel),
      delivered
    });
  }

  console.log(`[${notification.channel}] to=${notification.recipientAddress} ${notification.message}`);

  return markDeliveryAccepted(notification, {
    provider: options.consoleProvider,
    providerMessageId: buildProviderMessageId(notification.channel)
  });
}

async function persistDeliveredNotification(notification: NotificationRecord) {
  await updateNotification(notification);
  return notification;
}

async function attemptNotificationDelivery(notification: NotificationRecord) {
  try {
    return await persistDeliveredNotification(await deliverNotification(notification));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected notification delivery failure";
    return persistDeliveredNotification(markDeliveryFailure(notification, message));
  }
}

function buildNotificationRecord(
  event: DomainEvent,
  channel: NotificationRecord["channel"],
  recipientId: string,
  recipientAddress: string,
  provider: NotificationRecord["provider"],
  createdAt: string,
  messageOverride?: string
): NotificationRecord {
  return {
    id: buildNotificationId(),
    eventId: `${event.id}:${channel}:${recipientId}`,
    sourceEventType: event.eventType,
    relatedPrescriptionId: event.aggregateType === "prescription" ? event.aggregateId : undefined,
    channel,
    recipientId,
    recipientAddress,
    message: messageOverride ?? buildMessage(event) ?? "Notification update",
    status: "generated",
    provider,
    attemptCount: 0,
    maxAttempts: Math.max(1, appConfig.notificationMaxAttempts),
    createdAt,
    updatedAt: createdAt
  };
}

function buildManualNotificationRecord(input: {
  eventId: string;
  sourceEventType: string;
  relatedPrescriptionId?: string;
  channel: NotificationRecord["channel"];
  recipientId: string;
  recipientAddress: string;
  provider: NotificationRecord["provider"];
  createdAt: string;
  message: string;
}): NotificationRecord {
  return {
    id: buildNotificationId(),
    eventId: input.eventId,
    sourceEventType: input.sourceEventType,
    relatedPrescriptionId: input.relatedPrescriptionId,
    channel: input.channel,
    recipientId: input.recipientId,
    recipientAddress: input.recipientAddress,
    message: input.message,
    status: "generated",
    provider: input.provider,
    attemptCount: 0,
    maxAttempts: Math.max(1, appConfig.notificationMaxAttempts),
    createdAt: input.createdAt,
    updatedAt: input.createdAt
  };
}

export async function consumeDomainEvents(events: DomainEvent[]) {
  const generated: NotificationRecord[] = [];

  for (const event of events) {
    if (
      !isPrescriptionLifecycleEvent(event) &&
      !isProviderReceivedEvent(event) &&
      !isShipmentProgressEvent(event) &&
      !isPatientFacingWorkflowEvent(event) &&
      !isProviderWorkflowQuestionEvent(event) &&
      !isUserAccessEvent(event) &&
      !isPrescriptionReassignmentEvent(event) &&
      !isPrescriberResolutionEvent(event) &&
      !isPatientResponseEvent(event) &&
      !isProviderResponseEvent(event) &&
      !isPatientResponseReminderEvent(event) &&
      !isPatientResponseEscalationEvent(event) &&
      !isWorkflowEscalationEvent(event) &&
      !isStaleEscalationEvent(event)
    ) {
      continue;
    }

    const baseTime = new Date().toISOString();
    const notifications: NotificationRecord[] = [];

    if (isPrescriptionLifecycleEvent(event)) {
      const patientId = event.payload.patientId;
      const patient = await getPatient(patientId);
      notifications.push(
        buildNotificationRecord(event, "in_app", resolveRecipientId(event), patientId, "in_app", baseTime)
      );

      if (patient?.email && shouldSendPatientChannel(patient, "email")) {
        notifications.push(
          buildNotificationRecord(event, "email", patient.id, patient.email, "console-email", baseTime)
        );
      }

      if (patient?.phone && shouldSendPatientChannel(patient, "sms")) {
        notifications.push(
          buildNotificationRecord(event, "sms", patient.id, patient.phone, "console-sms", baseTime)
        );
      }
    }

    if (isShipmentProgressEvent(event)) {
      const patient = await getPatient(event.payload.patientId);
      const prescription = await getPrescription(event.payload.prescriptionId);
      const shipmentProgressMessage = buildPatientShipmentProgressMessage({
        prescriptionId: event.payload.prescriptionId,
        shipmentProgress: event.payload.shipmentProgress,
        estimatedDeliveryDate: prescription?.estimatedDeliveryDate,
        deliveredAt: event.payload.deliveredAt
      });

      notifications.push(
        buildNotificationRecord(event, "in_app", event.payload.patientId, event.payload.patientId, "in_app", baseTime, shipmentProgressMessage)
      );

      if (patient?.email && shouldSendPatientChannel(patient, "email")) {
        notifications.push(
          buildNotificationRecord(event, "email", patient.id, patient.email, "console-email", baseTime, shipmentProgressMessage)
        );
      }

      if (patient?.phone && shouldSendPatientChannel(patient, "sms")) {
        notifications.push(
          buildNotificationRecord(event, "sms", patient.id, patient.phone, "console-sms", baseTime, shipmentProgressMessage)
        );
      }
    }

    if (isProviderReceivedEvent(event)) {
      const prescription = await getPrescription(event.payload.prescriptionId);
      const providerAddress = resolveProviderNotificationAddress(event);

      if (providerAddress) {
        const statusUrl = buildProviderStatusUrl(event.payload.prescriptionId, providerAddress);
        notifications.push(
          buildNotificationRecord(
            event,
            "email",
            `provider:${providerAddress}`,
            providerAddress,
            "console-email",
            baseTime,
            buildProviderReceiptMessage({
              prescriptionId: event.payload.prescriptionId,
              medicationName: prescription?.medicationName,
              prescriberName: event.payload.prescriberName,
              practiceName: event.payload.practiceName,
              statusUrl
            })
          )
        );
      }
    }

    if (isProviderWorkflowQuestionEvent(event)) {
      const prescription = await getPrescription(event.payload.prescriptionId);
      const providerContact = resolvePrescriptionProviderContact(prescription);

      if (providerContact) {
        const statusUrl = buildProviderStatusUrl(event.payload.prescriptionId, providerContact.recipientAddress);
        notifications.push(
          buildNotificationRecord(
            event,
            "email",
            providerContact.recipientId,
            providerContact.recipientAddress,
            "console-email",
            baseTime,
            buildProviderClarificationMessage({
              prescriptionId: event.payload.prescriptionId,
              medicationName: prescription?.medicationName,
              prescriberName: providerContact.prescriberName,
              practiceName: providerContact.practiceName,
              note: event.payload.note,
              issueSubtype: event.payload.prescriberIssueSubtype,
              statusUrl
            })
          )
        );
      }
    }

    if (isPrescriberResolutionEvent(event)) {
      const prescription = await getPrescription(event.payload.prescriptionId);
      const providerContact = resolvePrescriptionProviderContact(prescription);
      const reviewedProviderReply = await hasProviderReplyBeforeResolution(event);

      if (providerContact) {
        const statusUrl = buildProviderStatusUrl(event.payload.prescriptionId, providerContact.recipientAddress);
        notifications.push(
          buildNotificationRecord(
            event,
            "email",
            providerContact.recipientId,
            providerContact.recipientAddress,
            "console-email",
            baseTime,
            buildProviderResolutionUpdateMessage({
              prescriptionId: event.payload.prescriptionId,
              medicationName: prescription?.medicationName,
              prescriberName: providerContact.prescriberName,
              practiceName: providerContact.practiceName,
              resolution: event.payload.resolution,
              note: event.payload.note,
              statusUrl,
              reviewedProviderReply,
              nextStep: buildProviderNextStepMessage(prescription)
            })
          )
        );
      }
    }

    if (isPrescriptionReassignmentEvent(event)) {
      const recipient = await getUserByUsername(event.payload.nextOwner);

      if (recipient) {
        notifications.push(
          buildNotificationRecord(event, "in_app", recipient.id, recipient.username, "in_app", baseTime)
        );

        if (looksLikeEmail(recipient.username)) {
          notifications.push(
            buildNotificationRecord(
              event,
              "email",
              recipient.id,
              recipient.username,
              "console-email",
              baseTime
            )
          );
        }
      }
    }

    if (isUserAccessEvent(event)) {
      notifications.push(
        buildNotificationRecord(event, "in_app", event.payload.userId, event.payload.username, "in_app", baseTime)
      );

      if (looksLikeEmail(event.payload.username)) {
        notifications.push(
          buildNotificationRecord(
            event,
            "email",
            event.payload.userId,
            event.payload.username,
            "console-email",
            baseTime
          )
        );
      }
    }

    if (isPatientFacingWorkflowEvent(event)) {
      const patientId = event.payload.patientId;
      const patient = await getPatient(patientId);
      const workflowMessage = buildPatientWorkflowMessage({
        workflowState: event.payload.toWorkflowState,
        reason: event.payload.reason as PrescriptionWorkflowReason | undefined,
        prescriptionId: event.payload.prescriptionId
      });

      if (workflowMessage) {
        notifications.push(
          buildNotificationRecord(event, "in_app", patientId, patientId, "in_app", baseTime, workflowMessage)
        );

        if (patient?.email && shouldSendPatientChannel(patient, "email")) {
          notifications.push(
            buildNotificationRecord(event, "email", patient.id, patient.email, "console-email", baseTime, workflowMessage)
          );
        }

        if (patient?.phone && shouldSendPatientChannel(patient, "sms")) {
          notifications.push(
            buildNotificationRecord(event, "sms", patient.id, patient.phone, "console-sms", baseTime, workflowMessage)
          );
        }
      }
    }

    if (isPatientResponseEvent(event)) {
      const admins = (await listUsers()).filter(
        (user) => user.role === "admin" && user.status === "active"
      );
      const patientResponseMessage = buildMessage(event);
      const prescription = await getPrescription(event.payload.prescriptionId);
      const potentialOwner = prescription?.assignedPharmacistUsername
        ? await getUserByUsername(prescription.assignedPharmacistUsername)
        : null;

      if (potentialOwner) {
        notifications.push(
          buildNotificationRecord(
            event,
            "in_app",
            potentialOwner.id,
            potentialOwner.username,
            "in_app",
            baseTime,
            patientResponseMessage
          )
        );

        if (looksLikeEmail(potentialOwner.username)) {
          notifications.push(
            buildNotificationRecord(
              event,
              "email",
              potentialOwner.id,
              potentialOwner.username,
              "console-email",
              baseTime,
              patientResponseMessage
            )
          );
        }
      }

      for (const admin of admins) {
        notifications.push(
          buildNotificationRecord(event, "in_app", admin.id, admin.username, "in_app", baseTime, patientResponseMessage)
        );

        if (looksLikeEmail(admin.username)) {
          notifications.push(
            buildNotificationRecord(
              event,
              "email",
              admin.id,
              admin.username,
              "console-email",
              baseTime,
              patientResponseMessage
            )
          );
        }
      }
    }

    if (isProviderResponseEvent(event)) {
      const admins = (await listUsers()).filter(
        (user) => user.role === "admin" && user.status === "active"
      );
      const prescription = await getPrescription(event.payload.prescriptionId);
      const providerResponseMessage = buildInternalProviderResponseMessage({
        prescriptionId: event.payload.prescriptionId,
        medicationName: prescription?.medicationName,
        recipientAddress: event.payload.recipientAddress,
        message: event.payload.message
      });
      const potentialOwner = prescription?.assignedPharmacistUsername
        ? await getUserByUsername(prescription.assignedPharmacistUsername)
        : null;

      if (potentialOwner) {
        notifications.push(
          buildNotificationRecord(
            event,
            "in_app",
            potentialOwner.id,
            potentialOwner.username,
            "in_app",
            baseTime,
            providerResponseMessage
          )
        );

        if (looksLikeEmail(potentialOwner.username)) {
          notifications.push(
            buildNotificationRecord(
              event,
              "email",
              potentialOwner.id,
              potentialOwner.username,
              "console-email",
              baseTime,
              providerResponseMessage
            )
          );
        }
      }

      for (const admin of admins) {
        notifications.push(
          buildNotificationRecord(
            event,
            "in_app",
            admin.id,
            admin.username,
            "in_app",
            baseTime,
            providerResponseMessage
          )
        );

        if (looksLikeEmail(admin.username)) {
          notifications.push(
            buildNotificationRecord(
              event,
              "email",
              admin.id,
              admin.username,
              "console-email",
              baseTime,
              providerResponseMessage
            )
          );
        }
      }
    }

    if (isPatientResponseReminderEvent(event)) {
      const patient = await getPatient(event.payload.patientId);
      const reminderMessage = buildMessage(event);

      notifications.push(
        buildNotificationRecord(event, "in_app", event.payload.patientId, event.payload.patientId, "in_app", baseTime, reminderMessage)
      );

      if (patient?.email && shouldSendPatientChannel(patient, "email")) {
        notifications.push(
          buildNotificationRecord(event, "email", patient.id, patient.email, "console-email", baseTime, reminderMessage)
        );
      }

      if (patient?.phone && shouldSendPatientChannel(patient, "sms")) {
        notifications.push(
          buildNotificationRecord(event, "sms", patient.id, patient.phone, "console-sms", baseTime, reminderMessage)
        );
      }
    }

    if (isPatientResponseEscalationEvent(event)) {
      const admins = (await listUsers()).filter(
        (user) => user.role === "admin" && user.status === "active"
      );
      const escalationMessage = buildMessage(event);

      for (const admin of admins) {
        notifications.push(
          buildNotificationRecord(event, "in_app", admin.id, admin.username, "in_app", baseTime, escalationMessage)
        );

        if (looksLikeEmail(admin.username)) {
          notifications.push(
            buildNotificationRecord(
              event,
              "email",
              admin.id,
              admin.username,
              "console-email",
              baseTime,
              escalationMessage
            )
          );
        }
      }
    }

    if (isWorkflowEscalationEvent(event)) {
      const admins = (await listUsers()).filter(
        (user) => user.role === "admin" && user.status === "active"
      );
      const escalationMessage = buildEscalationMessage(event);

      for (const admin of admins) {
        notifications.push(
          buildNotificationRecord(event, "in_app", admin.id, admin.username, "in_app", baseTime, escalationMessage)
        );

        if (looksLikeEmail(admin.username)) {
          notifications.push(
            buildNotificationRecord(
              event,
              "email",
              admin.id,
              admin.username,
              "console-email",
              baseTime,
              escalationMessage
            )
          );
        }
      }
    }

    if (isStaleEscalationEvent(event)) {
      const admins = (await listUsers()).filter(
        (user) => user.role === "admin" && user.status === "active"
      );
      const escalationMessage = buildStaleEscalationMessage(event);

      for (const admin of admins) {
        notifications.push(
          buildNotificationRecord(event, "in_app", admin.id, admin.username, "in_app", baseTime, escalationMessage)
        );

        if (looksLikeEmail(admin.username)) {
          notifications.push(
            buildNotificationRecord(
              event,
              "email",
              admin.id,
              admin.username,
              "console-email",
              baseTime,
              escalationMessage
            )
          );
        }
      }
    }

    for (const notification of notifications) {
      const inserted = await appendNotification(notification);

      if (!inserted) {
        continue;
      }

      generated.push(await attemptNotificationDelivery(notification));
    }
  }

  return generated;
}

export async function notifyActiveAdmins(input: {
  eventKey: string;
  sourceEventType: string;
  message: string;
  relatedPrescriptionId?: string;
}) {
  const admins = (await listUsers()).filter((user) => user.role === "admin" && user.status === "active");
  const createdAt = new Date().toISOString();
  const generated: NotificationRecord[] = [];

  for (const admin of admins) {
    const inApp = buildManualNotificationRecord({
      eventId: `${input.eventKey}:in_app:${admin.id}`,
      sourceEventType: input.sourceEventType,
      relatedPrescriptionId: input.relatedPrescriptionId,
      channel: "in_app",
      recipientId: admin.id,
      recipientAddress: admin.username,
      provider: "in_app",
      createdAt,
      message: input.message
    });
    const insertedInApp = await appendNotification(inApp);

    if (insertedInApp) {
      generated.push(await attemptNotificationDelivery(inApp));
    }

    if (looksLikeEmail(admin.username)) {
      const email = buildManualNotificationRecord({
        eventId: `${input.eventKey}:email:${admin.id}`,
        sourceEventType: input.sourceEventType,
        relatedPrescriptionId: input.relatedPrescriptionId,
        channel: "email",
        recipientId: admin.id,
        recipientAddress: admin.username,
        provider: "console-email",
        createdAt,
        message: input.message
      });
      const insertedEmail = await appendNotification(email);

      if (insertedEmail) {
        generated.push(await attemptNotificationDelivery(email));
      }
    }
  }

  return generated;
}

export async function listNotifications() {
  return readNotifications();
}

export async function markNotificationRead(notificationId: string) {
  const notifications = await readNotifications();
  const notification = notifications.find((candidate) => candidate.id === notificationId);

  if (!notification) {
    return null;
  }

  if (notification.readAt) {
    return notification;
  }

  const readAt = new Date().toISOString();
  return updateNotification({
    ...notification,
    readAt,
    updatedAt: readAt
  });
}

export async function dismissNotification(notificationId: string) {
  const notifications = await readNotifications();
  const notification = notifications.find((candidate) => candidate.id === notificationId);

  if (!notification) {
    return null;
  }

  if (notification.dismissedAt) {
    return notification;
  }

  const dismissedAt = new Date().toISOString();
  return updateNotification({
    ...notification,
    readAt: notification.readAt ?? dismissedAt,
    dismissedAt,
    updatedAt: dismissedAt
  });
}

export async function retryNotifications(notificationId?: string) {
  const now = Date.now();
  const notifications = await readNotifications();
  const retryable = notifications.filter((notification) => {
    if (notificationId && notification.id !== notificationId) {
      return false;
    }

    if (notification.status !== "pending" && notification.status !== "failed") {
      return false;
    }

    if (!notification.nextRetryAt) {
      return true;
    }

    return new Date(notification.nextRetryAt).getTime() <= now;
  });

  const retried: NotificationRecord[] = [];

  for (const notification of retryable) {
    retried.push(await attemptNotificationDelivery(notification));
  }

  return retried;
}

export async function processNotificationWebhook(input: {
  channel: NotificationRecord["channel"];
  notificationId?: string;
  providerMessageId?: string;
  status: "sent" | "delivered" | "failed";
  error?: string;
  occurredAt?: string;
}) {
  const notifications = await readNotifications();
  const notification = notifications.find((candidate) => {
    if (input.notificationId) {
      return candidate.id === input.notificationId;
    }

    return candidate.providerMessageId === input.providerMessageId;
  });

  if (!notification || notification.channel !== input.channel) {
    return null;
  }

  const occurredAt = input.occurredAt ?? new Date().toISOString();
  const nextStatus = input.status === "failed"
    ? notification.attemptCount < notification.maxAttempts
      ? "pending"
      : "failed"
    : input.status;

  const updated: NotificationRecord = {
    ...notification,
    status: nextStatus,
    lastError: input.status === "failed" ? input.error ?? "Provider marked delivery as failed" : undefined,
    nextRetryAt:
      input.status === "failed" && notification.attemptCount < notification.maxAttempts
        ? new Date(Date.now() + appConfig.notificationRetryDelayMs).toISOString()
        : undefined,
    deliveredAt: input.status === "delivered" ? occurredAt : notification.deliveredAt,
    lastWebhookAt: occurredAt,
    updatedAt: occurredAt
  };

  await updateNotification(updated);
  return updated;
}

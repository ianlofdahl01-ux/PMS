import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

type IntakeServiceModule = typeof import("./intake-service");
type UserServiceModule = typeof import("../../user-service/src/service");
type NotificationServiceModule = typeof import("../../notification-service/src/service");
type OperationsSettingsServiceModule = typeof import("../../operations-settings-service/src/service");

const currentDirectory = __dirname;
const compiledExtension = path.extname(__filename) === ".js" ? ".js" : ".ts";

async function withIsolatedWorkspace<T>(
  run: (
    modules: {
      intakeService: IntakeServiceModule;
      userService: UserServiceModule;
      notificationService: NotificationServiceModule;
      operationsSettingsService: OperationsSettingsServiceModule;
      workspaceRoot: string;
    }
  ) => Promise<T>
) {
  const originalCwd = process.cwd();
  const originalEnv = {
    PERSISTENCE_MODE: process.env.PERSISTENCE_MODE,
    EMAIL_PROVIDER_MODE: process.env.EMAIL_PROVIDER_MODE,
    SMS_PROVIDER_MODE: process.env.SMS_PROVIDER_MODE,
    API_BASE_URL: process.env.API_BASE_URL,
    POSTGRES_URL: process.env.POSTGRES_URL
  };
  const workspaceRoot = await mkdtemp(path.join(os.tmpdir(), "pharmacy-handoff-test-"));

  try {
    await mkdir(path.join(workspaceRoot, "data"), { recursive: true });
    process.chdir(workspaceRoot);
    process.env.PERSISTENCE_MODE = "file";
    process.env.EMAIL_PROVIDER_MODE = "console";
    process.env.SMS_PROVIDER_MODE = "console";
    delete process.env.API_BASE_URL;
    delete process.env.POSTGRES_URL;

    const intakeService = (await import(
      `${pathToFileURL(path.join(currentDirectory, `intake-service${compiledExtension}`)).href}?t=${Date.now()}`
    )) as IntakeServiceModule;
    const userService = (await import(
      `${pathToFileURL(path.join(currentDirectory, `../../user-service/src/service${compiledExtension}`)).href}?t=${Date.now()}`
    )) as UserServiceModule;
    const notificationService = (await import(
      `${pathToFileURL(path.join(currentDirectory, `../../notification-service/src/service${compiledExtension}`)).href}?t=${Date.now()}`
    )) as NotificationServiceModule;
    const operationsSettingsService = (await import(
      `${pathToFileURL(path.join(currentDirectory, `../../operations-settings-service/src/service${compiledExtension}`)).href}?t=${Date.now()}`
    )) as OperationsSettingsServiceModule;

    return await run({ intakeService, userService, notificationService, operationsSettingsService, workspaceRoot });
  } finally {
    process.chdir(originalCwd);

    for (const [key, value] of Object.entries(originalEnv)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }

    await rm(workspaceRoot, { recursive: true, force: true });
  }
}

async function updatePrescriptionRecord(
  workspaceRoot: string,
  prescriptionId: string,
  updates: Record<string, string | undefined>
) {
  const prescriptionsPath = path.join(workspaceRoot, "data", "prescriptions.json");
  const contents = await readFile(prescriptionsPath, "utf8");
  const prescriptions = JSON.parse(contents) as Array<Record<string, string | undefined> & { id: string }>;
  const updated = prescriptions.map((prescription) =>
    prescription.id === prescriptionId
      ? { ...prescription, ...updates }
      : prescription
  );

  await writeFile(prescriptionsPath, JSON.stringify(updated, null, 2), "utf8");
}

function buildWorkflowPolicy(overrides?: {
  received?: number;
  underReview?: number;
  paymentPending?: number;
  readyForFulfillment?: number;
  staleBlocked?: number;
  stalePaused?: number;
  reminderInterval?: number;
  escalation?: number;
  maxReminders?: number;
  familyOverrides?: Partial<
    Record<
      "insurance" | "prescriber" | "inventory" | "scheduling" | "shipment" | "outreach" | "patient_response",
      Partial<{
        received: number;
        underReview: number;
        paymentPending: number;
        readyForFulfillment: number;
        staleBlocked: number;
        stalePaused: number;
        reminderInterval: number;
        escalation: number;
        maxReminders: number;
      }>
    >
  >;
}) {
  const basePolicy = {
    stageSlaHours: {
      received: overrides?.received ?? 2,
      underReview: overrides?.underReview ?? 4,
      paymentPending: overrides?.paymentPending ?? 6,
      readyForFulfillment: overrides?.readyForFulfillment ?? 3
    },
    escalationPolicy: {
      staleBlockedHours: overrides?.staleBlocked ?? 2,
      stalePausedHours: overrides?.stalePaused ?? 4
    },
    patientResponseAutomation: {
      reminderIntervalHours: overrides?.reminderInterval ?? 24,
      escalationHours: overrides?.escalation ?? 48,
      maxReminders: overrides?.maxReminders ?? 2
    }
  };
  const families = [
    "insurance",
    "prescriber",
    "inventory",
    "scheduling",
    "shipment",
    "outreach",
    "patient_response"
  ] as const;

  return {
    ...basePolicy,
    familyPolicies: families.reduce<Record<(typeof families)[number], typeof basePolicy>>((summary, family) => {
      const familyOverride = overrides?.familyOverrides?.[family];
      summary[family] = {
        stageSlaHours: {
          received: familyOverride?.received ?? basePolicy.stageSlaHours.received,
          underReview: familyOverride?.underReview ?? basePolicy.stageSlaHours.underReview,
          paymentPending: familyOverride?.paymentPending ?? basePolicy.stageSlaHours.paymentPending,
          readyForFulfillment: familyOverride?.readyForFulfillment ?? basePolicy.stageSlaHours.readyForFulfillment
        },
        escalationPolicy: {
          staleBlockedHours: familyOverride?.staleBlocked ?? basePolicy.escalationPolicy.staleBlockedHours,
          stalePausedHours: familyOverride?.stalePaused ?? basePolicy.escalationPolicy.stalePausedHours
        },
        patientResponseAutomation: {
          reminderIntervalHours:
            familyOverride?.reminderInterval ?? basePolicy.patientResponseAutomation.reminderIntervalHours,
          escalationHours: familyOverride?.escalation ?? basePolicy.patientResponseAutomation.escalationHours,
          maxReminders: familyOverride?.maxReminders ?? basePolicy.patientResponseAutomation.maxReminders
        }
      };
      return summary;
    }, {} as Record<(typeof families)[number], typeof basePolicy>)
  };
}

async function run() {
  await withIsolatedWorkspace(async ({ intakeService, userService, notificationService, operationsSettingsService, workspaceRoot }) => {
    const shiftUsername = "shift.pharmacist@example.com";
    await userService.createUser({
      username: shiftUsername,
      displayName: "Shift Pharmacist",
      role: "pharmacist",
      password: "ShiftPass123",
      accessScope: "all",
      workflowPermissions: ["queue:view", "prescription:status:update", "audit:view", "events:view", "notifications:view"]
    });
    const adminUsername = "ops.admin@example.com";
    await userService.createUser({
      username: adminUsername,
      displayName: "Operations Admin",
      role: "admin",
      password: "AdminPass123",
      accessScope: "all",
      workflowPermissions: ["queue:view", "prescription:status:update", "audit:view", "events:view", "notifications:view", "users:manage"]
    });

    const intake = await intakeService.createIntakeSubmission({
      firstName: "Casey",
      lastName: "Shift",
      email: "casey.shift@example.com",
      phone: "555-0110",
      dateOfBirth: "1990-01-01",
      medicationName: "Clopidogrel 75 mg",
      quantity: 30,
      prescriptionNotes: "handoff integration test"
    });
    const prescriptionId = intake.prescription.id;

    const claimed = await intakeService.assignPrescriptionOwner(prescriptionId, "pharmacist", "pharmacist");
    assert.equal(claimed?.assignedPharmacistUsername, "pharmacist");

    await assert.rejects(
      () => intakeService.assignPrescriptionOwner(prescriptionId, "pharmacist", shiftUsername),
      /reassignment note is required/i
    );

    const reassignmentNote =
      "Shift change test: patient verified, insurer reviewed, next pharmacist can complete fulfillment.";
    const reassigned = await intakeService.assignPrescriptionOwner(
      prescriptionId,
      "pharmacist",
      shiftUsername,
      reassignmentNote
    );
    assert.equal(reassigned?.assignedPharmacistUsername, shiftUsername);

    const queueAfterReassign = await intakeService.getPharmacistQueue();
    const queueItem = queueAfterReassign.find((item) => item.prescription.id === prescriptionId);

    assert.ok(queueItem);
    assert.equal(queueItem?.latestHandoff?.previousOwner, "pharmacist");
    assert.equal(queueItem?.latestHandoff?.nextOwner, shiftUsername);
    assert.equal(queueItem?.latestHandoff?.note, reassignmentNote);
    assert.equal(queueItem?.latestHandoff?.acknowledgedAt, undefined);

    const notificationsAfterReassign = await notificationService.listNotifications();
    const internalAlert = notificationsAfterReassign.find(
      (notification) =>
        notification.sourceEventType === "prescription.reassigned" &&
        notification.relatedPrescriptionId === prescriptionId &&
        notification.channel === "in_app"
    );
    const internalAlertEmail = notificationsAfterReassign.find(
      (notification) =>
        notification.sourceEventType === "prescription.reassigned" &&
        notification.relatedPrescriptionId === prescriptionId &&
        notification.channel === "email"
    );

    assert.ok(internalAlert);
    assert.equal(internalAlert?.recipientAddress, shiftUsername);
    assert.match(internalAlert?.message ?? "", /handed off from pharmacist to shift\.pharmacist@example\.com/i);
    assert.match(internalAlert?.message ?? "", /next pharmacist can complete fulfillment/i);
    assert.ok(internalAlertEmail);
    assert.equal(internalAlertEmail?.recipientAddress, shiftUsername);
    assert.equal(internalAlert?.readAt, undefined);
    assert.equal(internalAlert?.dismissedAt, undefined);

    const readAlert = await notificationService.markNotificationRead(internalAlert!.id);
    assert.ok(readAlert?.readAt);
    assert.equal(readAlert?.dismissedAt, undefined);

    const dismissedAlert = await notificationService.dismissNotification(internalAlert!.id);
    assert.ok(dismissedAlert?.dismissedAt);
    assert.equal(dismissedAlert?.readAt, readAlert?.readAt);

    const acknowledged = await intakeService.acknowledgePrescriptionHandoff(
      prescriptionId,
      shiftUsername,
      "pharmacist"
    );
    assert.equal(acknowledged?.assignedPharmacistUsername, shiftUsername);

    const queueAfterAcknowledgment = await intakeService.getPharmacistQueue();
    const acknowledgedQueueItem = queueAfterAcknowledgment.find((item) => item.prescription.id === prescriptionId);

    assert.ok(acknowledgedQueueItem?.latestHandoff?.acknowledgedAt);
    assert.equal(acknowledgedQueueItem?.latestHandoff?.acknowledgedBy, shiftUsername);

    const auditEntries = await intakeService.getAuditTrail(prescriptionId);
    assert.deepEqual(
      auditEntries.slice(0, 3).map((entry) => entry.action),
      [
        "prescription.handoff_acknowledged",
        "prescription.reassigned",
        "prescription.claimed"
      ]
    );
    assert.equal(auditEntries[0]?.details.note, reassignmentNote);

    const adminIntake = await intakeService.createIntakeSubmission({
      firstName: "Morgan",
      lastName: "Escalation",
      email: "morgan.escalation@example.com",
      phone: "555-0111",
      dateOfBirth: "1991-02-02",
      medicationName: "Metformin 500 mg",
      quantity: 60,
      prescriptionNotes: "admin acknowledgment coverage"
    });
    const adminPrescriptionId = adminIntake.prescription.id;

    await intakeService.assignPrescriptionOwner(adminPrescriptionId, "pharmacist", "pharmacist");
    await intakeService.assignPrescriptionOwner(
      adminPrescriptionId,
      "pharmacist",
      shiftUsername,
      "Escalation path test: pharmacist handoff waiting on acknowledgment."
    );

    await assert.rejects(
      () => intakeService.acknowledgePrescriptionHandoff(adminPrescriptionId, "wrong.pharmacist", "pharmacist"),
      /currently assigned to shift\.pharmacist@example\.com/i
    );

    const adminAcknowledged = await intakeService.acknowledgePrescriptionHandoff(
      adminPrescriptionId,
      "operations.admin",
      "admin"
    );
    assert.equal(adminAcknowledged?.assignedPharmacistUsername, shiftUsername);

    const adminQueue = await intakeService.getPharmacistQueue();
    const adminQueueItem = adminQueue.find((item) => item.prescription.id === adminPrescriptionId);

    assert.ok(adminQueueItem?.latestHandoff?.acknowledgedAt);
    assert.equal(adminQueueItem?.latestHandoff?.acknowledgedBy, "operations.admin");

    const overdueIntake = await intakeService.createIntakeSubmission({
      firstName: "Avery",
      lastName: "Overdue",
      email: "avery.overdue@example.com",
      phone: "555-0112",
      dateOfBirth: "1988-03-03",
      medicationName: "Rosuvastatin 10 mg",
      quantity: 30,
      prescriptionNotes: "overdue queue test"
    });
    const dueSoonIntake = await intakeService.createIntakeSubmission({
      firstName: "Jordan",
      lastName: "Soon",
      email: "jordan.soon@example.com",
      phone: "555-0113",
      dateOfBirth: "1987-04-04",
      medicationName: "Losartan 50 mg",
      quantity: 30,
      prescriptionNotes: "due soon queue test"
    });

    await updatePrescriptionRecord(
      workspaceRoot,
      overdueIntake.prescription.id,
      { createdAt: new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString() }
    );
    await updatePrescriptionRecord(
      workspaceRoot,
      dueSoonIntake.prescription.id,
      { createdAt: new Date(Date.now() - 90 * 60 * 1000).toISOString() }
    );

    const intelligentQueue = await intakeService.getPharmacistQueue();
    const overdueQueueItem = intelligentQueue.find((item) => item.prescription.id === overdueIntake.prescription.id);
    const dueSoonQueueItem = intelligentQueue.find((item) => item.prescription.id === dueSoonIntake.prescription.id);

    assert.ok(overdueQueueItem);
    assert.equal(overdueQueueItem?.worklist.agingBucket, "overdue");
    assert.equal(overdueQueueItem?.worklist.priority, "critical");
    assert.match(overdueQueueItem?.worklist.reasons.join(" | ") ?? "", /SLA overdue/i);
    assert.ok((overdueQueueItem?.worklist.minutesUntilDue ?? 0) < 0);

    assert.ok(dueSoonQueueItem);
    assert.equal(dueSoonQueueItem?.worklist.agingBucket, "due_soon");
    assert.equal(dueSoonQueueItem?.worklist.priority, "high");
    assert.match(dueSoonQueueItem?.worklist.reasons.join(" | ") ?? "", /SLA due soon/i);
    assert.ok((dueSoonQueueItem?.worklist.minutesUntilDue ?? 0) > 0);
    assert.ok((overdueQueueItem?.worklist.priorityScore ?? 0) > (dueSoonQueueItem?.worklist.priorityScore ?? 0));

    const customizedWorkflowPolicy = await operationsSettingsService.updateOperationalWorkflowPolicy(
      "ops.admin@example.com",
      buildWorkflowPolicy({
        received: 4,
        underReview: 4,
        paymentPending: 6,
        readyForFulfillment: 3,
        staleBlocked: 3,
        stalePaused: 5,
        reminderInterval: 12,
        escalation: 24,
        maxReminders: 1
      })
    );
    assert.equal(customizedWorkflowPolicy.workflowPolicy.stageSlaHours.received, 4);

    const queueWithCustomPolicy = await intakeService.getPharmacistQueue();
    const overdueWithCustomPolicy = queueWithCustomPolicy.find((item) => item.prescription.id === overdueIntake.prescription.id);
    const dueSoonWithCustomPolicy = queueWithCustomPolicy.find((item) => item.prescription.id === dueSoonIntake.prescription.id);
    assert.equal(overdueWithCustomPolicy?.worklist.agingBucket, "due_soon");
    assert.equal(dueSoonWithCustomPolicy?.worklist.agingBucket, "on_track");

    await operationsSettingsService.updateOperationalWorkflowPolicy("ops.admin@example.com", buildWorkflowPolicy());

    const executionIntake = await intakeService.createIntakeSubmission({
      firstName: "Taylor",
      lastName: "Execution",
      email: "taylor.execution@example.com",
      phone: "555-0114",
      dateOfBirth: "1986-05-05",
      medicationName: "Atorvastatin 20 mg",
      quantity: 30,
      prescriptionNotes: "workflow state test"
    });

    await intakeService.assignPrescriptionOwner(executionIntake.prescription.id, "pharmacist", "pharmacist");

    const inProgressPrescription = await intakeService.movePrescriptionToWorkflowState(
      executionIntake.prescription.id,
      "in_progress",
      "pharmacist",
      "pharmacist",
      {
        note: "Pharmacist started clinical review."
      }
    );
    assert.equal(inProgressPrescription?.workflowState, "in_progress");

    const pausedPrescription = await intakeService.movePrescriptionToWorkflowState(
      executionIntake.prescription.id,
      "paused",
      "pharmacist",
      "pharmacist",
      {
        reason: "patient_response",
        note: "Waiting on the patient to confirm delivery address.",
        snoozedUntil: new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString()
      }
    );
    assert.equal(pausedPrescription?.workflowState, "paused");
    assert.equal(pausedPrescription?.workflowStateReason, "patient_response");
    assert.ok(pausedPrescription?.snoozedUntil);

    const patientResponded = await intakeService.recordPatientResponse(
      executionIntake.prescription.id,
      "My delivery address is confirmed and someone will be home after 3 PM."
    );
    assert.equal(patientResponded?.workflowState, "pending");
    assert.equal(patientResponded?.workflowStateReason, undefined);

    const queueAfterPatientResponse = await intakeService.getPharmacistQueue();
    const patientResponseQueueItem = queueAfterPatientResponse.find(
      (item) => item.prescription.id === executionIntake.prescription.id
    );
    assert.ok(patientResponseQueueItem);
    assert.equal(patientResponseQueueItem?.worklist.patientResponseNeedsReview, true);
    assert.equal(patientResponseQueueItem?.worklist.executionBucket, "active");
    assert.equal(patientResponseQueueItem?.latestPatientResponse?.message, "My delivery address is confirmed and someone will be home after 3 PM.");
    assert.equal(patientResponseQueueItem?.outreachResolution?.resolution, "resolved_after_reply");
    assert.match(patientResponseQueueItem?.worklist.reasons.join(" | ") ?? "", /Patient replied and work can resume/i);

    const notificationsAfterPatientResponse = await notificationService.listNotifications();
    const pharmacistPatientResponseAlert = notificationsAfterPatientResponse.find(
      (notification) =>
        notification.sourceEventType === "prescription.patient_responded" &&
        notification.relatedPrescriptionId === executionIntake.prescription.id &&
        notification.channel === "in_app" &&
        notification.recipientAddress === "pharmacist"
    );
    const adminPatientResponseAlert = notificationsAfterPatientResponse.find(
      (notification) =>
        notification.sourceEventType === "prescription.patient_responded" &&
        notification.relatedPrescriptionId === executionIntake.prescription.id &&
        notification.channel === "email" &&
        notification.recipientAddress === adminUsername
    );
    assert.ok(pharmacistPatientResponseAlert);
    assert.ok(adminPatientResponseAlert);
    assert.match(pharmacistPatientResponseAlert?.message ?? "", /Patient responded/i);
    assert.equal(pharmacistPatientResponseAlert?.readAt, undefined);

    const blockedPrescription = await intakeService.movePrescriptionToWorkflowState(
      executionIntake.prescription.id,
      "blocked",
      "pharmacist",
      "pharmacist",
      {
        reason: "insurance_issue",
        insuranceIssueSubtype: "prior_authorization",
        note: "Payer returned a coverage rejection that needs escalation."
      }
    );
    assert.equal(blockedPrescription?.workflowState, "blocked");
    assert.equal(blockedPrescription?.workflowStateReason, "insurance_issue");
    assert.equal(blockedPrescription?.insuranceIssueSubtype, "prior_authorization");
    assert.equal(blockedPrescription?.snoozedUntil, undefined);

    const workflowQueue = await intakeService.getPharmacistQueue();
    const workflowQueueItem = workflowQueue.find((item) => item.prescription.id === executionIntake.prescription.id);

    assert.ok(workflowQueueItem);
    assert.equal(workflowQueueItem?.worklist.executionBucket, "watch");
    assert.equal(workflowQueueItem?.worklist.awaitingExternalResponse, true);
    assert.equal(workflowQueueItem?.worklist.agingBucket, "on_track");
    assert.equal(workflowQueueItem?.insuranceIssueSubtype, "prior_authorization");
    assert.ok((workflowQueueItem?.worklist.priorityScore ?? 0) < (dueSoonQueueItem?.worklist.priorityScore ?? 0));
    assert.match(workflowQueueItem?.worklist.reasons.join(" | ") ?? "", /Awaiting external response/i);
    assert.match(workflowQueueItem?.worklist.reasons.join(" | ") ?? "", /prior authorization/i);

    await operationsSettingsService.updateOperationalWorkflowPolicy(
      "ops.admin@example.com",
      buildWorkflowPolicy({
        familyOverrides: {
          insurance: {
            staleBlocked: 1
          }
        }
      })
    );
    await updatePrescriptionRecord(workspaceRoot, executionIntake.prescription.id, {
      workflowStateUpdatedAt: new Date(Date.now() - 90 * 60 * 1000).toISOString()
    });
    await operationsSettingsService.updateOperationalAnalyticsThresholds("ops.admin@example.com", {
      blockedBacklogCount: 99,
      shipmentHealthMinimumOpenCount: 99,
      shipmentHealthSignals: ["watch", "worsening"],
      ownerOverloadActiveCount: 99,
      ownerOverloadBlockedCount: 99,
      ownerOverloadOverdueCount: 99,
      ownerOverloadPatientReplyCount: 99
    });

    const familySpecificEscalationSweep = await intakeService.runOperationalEscalationSweep("ops.admin@example.com");
    assert.equal(familySpecificEscalationSweep.staleWorkflowEscalations.length, 1);
    assert.equal(
      familySpecificEscalationSweep.staleWorkflowEscalations[0]?.prescription.id,
      executionIntake.prescription.id
    );

    await operationsSettingsService.updateOperationalWorkflowPolicy("ops.admin@example.com", buildWorkflowPolicy());
    await operationsSettingsService.updateOperationalAnalyticsThresholds("ops.admin@example.com", {
      blockedBacklogCount: 1,
      shipmentHealthMinimumOpenCount: 1,
      shipmentHealthSignals: ["watch", "worsening"],
      ownerOverloadActiveCount: 4,
      ownerOverloadBlockedCount: 2,
      ownerOverloadOverdueCount: 2,
      ownerOverloadPatientReplyCount: 2
    });

    const updatedAuditEntries = await intakeService.getAuditTrail(executionIntake.prescription.id);
    assert.equal(updatedAuditEntries[0]?.action, "prescription.workflow_updated");

    const workflowEvents = await intakeService.getRecentEvents();
    const workflowEvent = workflowEvents.find(
      (event) =>
        event.aggregateId === executionIntake.prescription.id &&
        event.eventType === "prescription.workflow_updated"
    );
    assert.ok(workflowEvent);

    const notificationsAfterWorkflowEscalation = await notificationService.listNotifications();
    const adminInAppEscalation = notificationsAfterWorkflowEscalation.find(
      (notification) =>
        notification.sourceEventType === "prescription.workflow_updated" &&
        notification.relatedPrescriptionId === executionIntake.prescription.id &&
        notification.channel === "in_app" &&
        notification.recipientAddress === adminUsername
    );
    const adminEmailEscalation = notificationsAfterWorkflowEscalation.find(
      (notification) =>
        notification.sourceEventType === "prescription.workflow_updated" &&
        notification.relatedPrescriptionId === executionIntake.prescription.id &&
        notification.channel === "email" &&
        notification.recipientAddress === adminUsername
    );
    const patientEmailDelayNotification = notificationsAfterWorkflowEscalation.find(
      (notification) =>
        notification.sourceEventType === "prescription.workflow_updated" &&
        notification.relatedPrescriptionId === executionIntake.prescription.id &&
        notification.channel === "email" &&
        notification.recipientAddress === "taylor.execution@example.com"
    );
    assert.ok(adminInAppEscalation);
    assert.ok(adminEmailEscalation);
    assert.ok(patientEmailDelayNotification);
    assert.match(adminInAppEscalation?.message ?? "", /needs admin attention/i);
    assert.match(adminInAppEscalation?.message ?? "", /insurance issue/i);
    assert.match(patientEmailDelayNotification?.message ?? "", /coverage or insurance question/i);

    await intakeService.logPayerOutreachAttempt(executionIntake.prescription.id, "pharmacist", "pharmacist", {
      channel: "fax",
      insuranceIssueSubtype: "prior_authorization",
      note: "Submitted the prior authorization packet with chart notes to the payer."
    });

    const insuranceResolved = await intakeService.resolveInsuranceWorkflow(
      executionIntake.prescription.id,
      "pharmacist",
      "pharmacist",
      {
        resolution: "authorization_approved",
        channel: "portal",
        insuranceIssueSubtype: "prior_authorization",
        note: "Prior authorization approved by payer and ready to resume review."
      }
    );
    assert.equal(insuranceResolved?.workflowState, "pending");
    assert.equal(insuranceResolved?.workflowStateReason, undefined);
    assert.equal(insuranceResolved?.insuranceResolution, "authorization_approved");

    const queueAfterInsuranceResolution = await intakeService.getPharmacistQueue();
    const insuranceQueueItem = queueAfterInsuranceResolution.find(
      (item) => item.prescription.id === executionIntake.prescription.id
    );
    assert.equal(insuranceQueueItem?.recentPayerOutreachAttempts[0]?.channel, "fax");
    assert.match(insuranceQueueItem?.recentPayerOutreachAttempts[0]?.note ?? "", /prior authorization packet/i);
    assert.equal(insuranceQueueItem?.insuranceResolution?.resolution, "authorization_approved");
    assert.match(insuranceQueueItem?.worklist.reasons.join(" | ") ?? "", /Coverage resolution/i);

    const prescriberBlocked = await intakeService.movePrescriptionToWorkflowState(
      executionIntake.prescription.id,
      "blocked",
      "pharmacist",
      "pharmacist",
      {
        reason: "provider_question",
        prescriberIssueSubtype: "clarification_needed",
        note: "Waiting on the prescriber to clarify dosing instructions."
      }
    );
    assert.equal(prescriberBlocked?.workflowStateReason, "provider_question");
    assert.equal(prescriberBlocked?.prescriberIssueSubtype, "clarification_needed");

    await intakeService.logPrescriberOutreachAttempt(executionIntake.prescription.id, "pharmacist", "pharmacist", {
      channel: "fax",
      prescriberIssueSubtype: "clarification_needed",
      note: "Faxed clarification request to the prescriber office with callback instructions."
    });

    const prescriberResolved = await intakeService.resolvePrescriberWorkflow(
      executionIntake.prescription.id,
      "pharmacist",
      "pharmacist",
      {
        resolution: "clarification_received",
        channel: "fax",
        prescriberIssueSubtype: "clarification_needed",
        note: "Prescriber confirmed the intended dosing schedule and work can resume."
      }
    );
    assert.equal(prescriberResolved?.workflowState, "pending");
    assert.equal(prescriberResolved?.prescriberResolution, "clarification_received");

    const queueAfterPrescriberResolution = await intakeService.getPharmacistQueue();
    const prescriberQueueItem = queueAfterPrescriberResolution.find(
      (item) => item.prescription.id === executionIntake.prescription.id
    );
    assert.equal(prescriberQueueItem?.recentPrescriberOutreachAttempts[0]?.channel, "fax");
    assert.match(prescriberQueueItem?.recentPrescriberOutreachAttempts[0]?.note ?? "", /clarification request/i);
    assert.equal(prescriberQueueItem?.prescriberResolution?.resolution, "clarification_received");
    assert.match(prescriberQueueItem?.worklist.reasons.join(" | ") ?? "", /Prescriber resolution/i);

    const inventoryBlocked = await intakeService.movePrescriptionToWorkflowState(
      executionIntake.prescription.id,
      "blocked",
      "pharmacist",
      "pharmacist",
      {
        reason: "inventory_shortage",
        inventoryIssueSubtype: "manufacturer_backorder",
        note: "Manufacturer backorder is preventing fulfillment."
      }
    );
    assert.equal(inventoryBlocked?.workflowStateReason, "inventory_shortage");
    assert.equal(inventoryBlocked?.inventoryIssueSubtype, "manufacturer_backorder");

    await intakeService.logSupplierOutreachAttempt(executionIntake.prescription.id, "pharmacist", "pharmacist", {
      channel: "portal",
      inventoryIssueSubtype: "manufacturer_backorder",
      note: "Wholesaler portal confirmed a restock ETA for next shipment window."
    });

    const inventoryResolved = await intakeService.resolveInventoryWorkflow(
      executionIntake.prescription.id,
      "pharmacist",
      "pharmacist",
      {
        resolution: "stock_confirmed",
        channel: "portal",
        inventoryIssueSubtype: "manufacturer_backorder",
        note: "Replacement stock is confirmed and ready for fulfillment."
      }
    );
    assert.equal(inventoryResolved?.workflowState, "pending");
    assert.equal(inventoryResolved?.inventoryResolution, "stock_confirmed");

    const queueAfterInventoryResolution = await intakeService.getPharmacistQueue();
    const inventoryQueueItem = queueAfterInventoryResolution.find(
      (item) => item.prescription.id === executionIntake.prescription.id
    );
    assert.equal(inventoryQueueItem?.recentSupplierOutreachAttempts[0]?.channel, "portal");
    assert.match(inventoryQueueItem?.recentSupplierOutreachAttempts[0]?.note ?? "", /restock ETA/i);
    assert.equal(inventoryQueueItem?.inventoryResolution?.resolution, "stock_confirmed");
    assert.match(inventoryQueueItem?.worklist.reasons.join(" | ") ?? "", /Inventory resolution/i);

    const schedulingBlocked = await intakeService.movePrescriptionToWorkflowState(
      executionIntake.prescription.id,
      "blocked",
      "pharmacist",
      "pharmacist",
      {
        reason: "fulfillment_delay",
        schedulingFulfillmentIssueSubtype: "delivery_window_coordination",
        note: "Patient requested evening delivery and courier slot still needs confirmation."
      }
    );
    assert.equal(schedulingBlocked?.workflowStateReason, "fulfillment_delay");
    assert.equal(schedulingBlocked?.schedulingFulfillmentIssueSubtype, "delivery_window_coordination");

    await intakeService.logSchedulingOutreachAttempt(executionIntake.prescription.id, "pharmacist", "pharmacist", {
      channel: "courier",
      schedulingFulfillmentIssueSubtype: "delivery_window_coordination",
      note: "Courier dispatch confirmed an evening delivery route opening for tomorrow."
    });

    const schedulingResolved = await intakeService.resolveSchedulingFulfillmentWorkflow(
      executionIntake.prescription.id,
      "pharmacist",
      "pharmacist",
      {
        resolution: "delivery_scheduled",
        channel: "courier",
        schedulingFulfillmentIssueSubtype: "delivery_window_coordination",
        note: "Delivery window confirmed with the courier and patient instructions documented."
      }
    );
    assert.equal(schedulingResolved?.workflowState, "pending");
    assert.equal(schedulingResolved?.schedulingFulfillmentResolution, "delivery_scheduled");

    const queueAfterSchedulingResolution = await intakeService.getPharmacistQueue();
    const schedulingQueueItem = queueAfterSchedulingResolution.find(
      (item) => item.prescription.id === executionIntake.prescription.id
    );
    assert.equal(schedulingQueueItem?.recentSchedulingOutreachAttempts[0]?.channel, "courier");
    assert.match(schedulingQueueItem?.recentSchedulingOutreachAttempts[0]?.note ?? "", /evening delivery route/i);
    assert.equal(schedulingQueueItem?.schedulingFulfillmentResolution?.resolution, "delivery_scheduled");
    assert.match(schedulingQueueItem?.worklist.reasons.join(" | ") ?? "", /Fulfillment resolution/i);

    const shippedForException = await intakeService.movePrescriptionToStatus(
      executionIntake.prescription.id,
      "shipped",
      "pharmacist",
      "Shipment left the pharmacy and handed off to the carrier.",
      {
        shipmentCarrier: "UPS",
        trackingNumber: "1Z999TESTTRACK",
        estimatedDeliveryDate: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString()
      }
    );
    assert.equal(shippedForException?.status, "shipped");

    const shipmentBlocked = await intakeService.movePrescriptionToWorkflowState(
      executionIntake.prescription.id,
      "blocked",
      "pharmacist",
      "pharmacist",
      {
        reason: "shipment_exception",
        shipmentIssueSubtype: "delivery_failed",
        note: "Carrier reported a failed delivery attempt and signature issue."
      }
    );
    assert.equal(shipmentBlocked?.workflowStateReason, "shipment_exception");
    assert.equal(shipmentBlocked?.shipmentIssueSubtype, "delivery_failed");

    await intakeService.logCarrierOutreachAttempt(executionIntake.prescription.id, "pharmacist", "pharmacist", {
      channel: "carrier_portal",
      shipmentIssueSubtype: "delivery_failed",
      note: "Carrier portal shows a redelivery request and signature retry window."
    });

    const shipmentResolved = await intakeService.resolveShipmentWorkflow(
      executionIntake.prescription.id,
      "pharmacist",
      "pharmacist",
      {
        resolution: "redelivery_scheduled",
        channel: "carrier_portal",
        shipmentIssueSubtype: "delivery_failed",
        note: "Carrier confirmed a new delivery attempt for the next business day."
      }
    );
    assert.equal(shipmentResolved?.workflowState, "pending");
    assert.equal(shipmentResolved?.shipmentResolution, "redelivery_scheduled");

    const queueAfterShipmentResolution = await intakeService.getPharmacistQueue();
    const shipmentQueueItem = queueAfterShipmentResolution.find(
      (item) => item.prescription.id === executionIntake.prescription.id
    );
    assert.equal(shipmentQueueItem?.recentCarrierOutreachAttempts[0]?.channel, "carrier_portal");
    assert.match(shipmentQueueItem?.recentCarrierOutreachAttempts[0]?.note ?? "", /redelivery request/i);
    assert.equal(shipmentQueueItem?.shipmentResolution?.resolution, "redelivery_scheduled");
    assert.match(shipmentQueueItem?.worklist.reasons.join(" | ") ?? "", /Shipment resolution/i);

    const reminderIntake = await intakeService.createIntakeSubmission({
      firstName: "Riley",
      lastName: "Reminder",
      email: "riley.reminder@example.com",
      phone: "555-0115",
      dateOfBirth: "1985-06-06",
      medicationName: "Levothyroxine 50 mcg",
      quantity: 30,
      prescriptionNotes: "patient response reminder automation"
    });

    await intakeService.assignPrescriptionOwner(reminderIntake.prescription.id, "pharmacist", "pharmacist");
    await intakeService.movePrescriptionToWorkflowState(
      reminderIntake.prescription.id,
      "paused",
      "pharmacist",
      "pharmacist",
      {
        reason: "patient_response",
        note: "Need the patient to confirm preferred pickup time."
      }
    );

    await updatePrescriptionRecord(workspaceRoot, reminderIntake.prescription.id, {
      workflowStateUpdatedAt: new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString()
    });

    const reminderSweep = await intakeService.runOperationalEscalationSweep("ops.admin@example.com");
    assert.equal(reminderSweep.patientResponseReminders.length, 1);
    assert.equal(reminderSweep.patientResponseEscalations.length, 0);
    assert.equal(reminderSweep.patientResponseReminders[0]?.prescription.id, reminderIntake.prescription.id);

    await intakeService.logOutreachAttempt(reminderIntake.prescription.id, "pharmacist", "pharmacist", {
      channel: "phone",
      note: "Called patient and left a voicemail with callback instructions."
    });

    const queueAfterOutreachAttempt = await intakeService.getPharmacistQueue();
    const outreachAttemptQueueItem = queueAfterOutreachAttempt.find(
      (item) => item.prescription.id === reminderIntake.prescription.id
    );
    assert.ok(outreachAttemptQueueItem?.recentOutreachAttempts.length);
    assert.equal(outreachAttemptQueueItem?.recentOutreachAttempts[0]?.channel, "phone");
    assert.match(outreachAttemptQueueItem?.recentOutreachAttempts[0]?.note ?? "", /voicemail/i);

    const notificationsAfterReminderSweep = await notificationService.listNotifications();
    const patientReminderEmail = notificationsAfterReminderSweep.find(
      (notification) =>
        notification.sourceEventType === "prescription.patient_response_reminder_sent" &&
        notification.relatedPrescriptionId === reminderIntake.prescription.id &&
        notification.channel === "email" &&
        notification.recipientAddress === "riley.reminder@example.com"
    );
    assert.ok(patientReminderEmail);
    assert.match(patientReminderEmail?.message ?? "", /Reminder: we still need your response/i);

    await operationsSettingsService.updateOperationalWorkflowPolicy(
      "ops.admin@example.com",
      buildWorkflowPolicy({
        reminderInterval: 12,
        escalation: 24,
        maxReminders: 1
      })
    );

    const queueWithCustomReminderPolicy = await intakeService.getPharmacistQueue();
    const reminderPolicyQueueItem = queueWithCustomReminderPolicy.find(
      (item) => item.prescription.id === reminderIntake.prescription.id
    );
    assert.equal(reminderPolicyQueueItem?.patientResponseFollowUp?.nextReminderAt, undefined);

    await operationsSettingsService.updateOperationalWorkflowPolicy("ops.admin@example.com", buildWorkflowPolicy());

    const escalationIntake = await intakeService.createIntakeSubmission({
      firstName: "Morgan",
      lastName: "Silent",
      email: "morgan.silent@example.com",
      phone: "555-0116",
      dateOfBirth: "1984-07-07",
      medicationName: "Montelukast 10 mg",
      quantity: 30,
      prescriptionNotes: "patient response escalation automation"
    });

    await intakeService.assignPrescriptionOwner(escalationIntake.prescription.id, "pharmacist", "pharmacist");
    await intakeService.movePrescriptionToWorkflowState(
      escalationIntake.prescription.id,
      "paused",
      "pharmacist",
      "pharmacist",
      {
        reason: "patient_response",
        note: "Need the patient to confirm the best callback number."
      }
    );

    await updatePrescriptionRecord(workspaceRoot, escalationIntake.prescription.id, {
      workflowStateUpdatedAt: new Date(Date.now() - 49 * 60 * 60 * 1000).toISOString()
    });

    const escalationSweep = await intakeService.runOperationalEscalationSweep("ops.admin@example.com");
    assert.equal(escalationSweep.patientResponseEscalations.length, 1);
    assert.equal(escalationSweep.patientResponseEscalations[0]?.prescription.id, escalationIntake.prescription.id);

    const notificationsAfterResponseEscalation = await notificationService.listNotifications();
    const patientResponseEscalationAlert = notificationsAfterResponseEscalation.find(
      (notification) =>
        notification.sourceEventType === "prescription.patient_response_escalated" &&
        notification.relatedPrescriptionId === escalationIntake.prescription.id &&
        notification.channel === "email" &&
        notification.recipientAddress === adminUsername
    );
    assert.ok(patientResponseEscalationAlert);
    assert.match(patientResponseEscalationAlert?.message ?? "", /missed its response window/i);

    const unreachablePrescription = await intakeService.resolveOutreachWorkflow(
      escalationIntake.prescription.id,
      "ops.admin@example.com",
      "admin",
      {
        resolution: "unable_to_reach",
        channel: "phone",
        note: "Multiple calls and text follow-ups completed with no response."
      }
    );
    assert.equal(unreachablePrescription?.workflowState, "blocked");
    assert.equal(unreachablePrescription?.workflowStateReason, "other");
    assert.equal(unreachablePrescription?.outreachResolution, "unable_to_reach");

    const queueAfterResolution = await intakeService.getPharmacistQueue();
    const resolvedQueueItem = queueAfterResolution.find((item) => item.prescription.id === escalationIntake.prescription.id);
    assert.equal(resolvedQueueItem?.prescription.outreachResolution, "unable_to_reach");
    assert.match(resolvedQueueItem?.worklist.reasons.join(" | ") ?? "", /unable to reach patient/i);

    await updatePrescriptionRecord(workspaceRoot, escalationIntake.prescription.id, {
      workflowStateUpdatedAt: new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString()
    });

    const defaultThresholdView = await operationsSettingsService.getOperationalAnalyticsThresholdView();
    assert.equal(defaultThresholdView.thresholds.blockedBacklogCount, 1);
    const notificationsBeforeSuppression = await notificationService.listNotifications();
    const thresholdAlertCountBeforeSuppress = notificationsBeforeSuppression.filter(
      (notification) =>
        notification.sourceEventType === "operations.analytics_threshold" &&
        notification.recipientAddress === adminUsername
    ).length;

    const suppressedThresholds = await operationsSettingsService.updateOperationalAnalyticsThresholds(
      "ops.admin@example.com",
      {
        blockedBacklogCount: 2,
        shipmentHealthMinimumOpenCount: 99,
        shipmentHealthSignals: ["watch", "worsening"],
        ownerOverloadActiveCount: 99,
        ownerOverloadBlockedCount: 99,
        ownerOverloadOverdueCount: 99,
        ownerOverloadPatientReplyCount: 99
      }
    );
    assert.equal(suppressedThresholds.updatedBy, "ops.admin@example.com");
    assert.equal(suppressedThresholds.analyticsAlertThresholds.blockedBacklogCount, 2);

    const staleEscalations = await intakeService.runOperationalEscalationSweep("ops.admin@example.com");
    assert.equal(staleEscalations.staleWorkflowEscalations.length, 1);
    assert.equal(staleEscalations.staleWorkflowEscalations[0]?.prescription.id, escalationIntake.prescription.id);
    assert.equal(staleEscalations.analyticsThresholdAlerts.length, 0);

    const notificationsAfterSweep = await notificationService.listNotifications();
    const staleAdminAlert = notificationsAfterSweep.find(
      (notification) =>
        notification.sourceEventType === "prescription.escalated" &&
        notification.relatedPrescriptionId === escalationIntake.prescription.id &&
        notification.channel === "in_app" &&
        notification.recipientAddress === adminUsername
    );
    assert.ok(staleAdminAlert);
    assert.match(staleAdminAlert?.message ?? "", /stale/i);
    const thresholdAlertsAfterSweep = notificationsAfterSweep.filter(
      (notification) =>
        notification.sourceEventType === "operations.analytics_threshold" &&
        notification.recipientAddress === adminUsername
    );
    assert.equal(thresholdAlertsAfterSweep.length, thresholdAlertCountBeforeSuppress);

    const enabledThresholds = await operationsSettingsService.updateOperationalAnalyticsThresholds(
      "ops.admin@example.com",
      {
        blockedBacklogCount: 1,
        shipmentHealthMinimumOpenCount: 99,
        shipmentHealthSignals: ["watch", "worsening"],
        ownerOverloadActiveCount: 99,
        ownerOverloadBlockedCount: 99,
        ownerOverloadOverdueCount: 99,
        ownerOverloadPatientReplyCount: 99
      }
    );
    assert.equal(enabledThresholds.analyticsAlertThresholds.blockedBacklogCount, 1);

    const thresholdEnabledSweep = await intakeService.runOperationalEscalationSweep("ops.admin@example.com");
    assert.equal(thresholdEnabledSweep.staleWorkflowEscalations.length, 0);
    assert.equal(thresholdEnabledSweep.patientResponseEscalations.length, 0);
    assert.ok(thresholdEnabledSweep.analyticsThresholdAlerts.length >= 1);

    const notificationsAfterThresholdEnable = await notificationService.listNotifications();
    const thresholdAlertsAfterEnable = notificationsAfterThresholdEnable.filter(
      (notification) =>
        notification.sourceEventType === "operations.analytics_threshold" &&
        notification.recipientAddress === adminUsername
    );
    assert.ok(thresholdAlertsAfterEnable.length >= thresholdAlertCountBeforeSuppress + 1);

    const repeatedSweep = await intakeService.runOperationalEscalationSweep("ops.admin@example.com");
    assert.equal(repeatedSweep.staleWorkflowEscalations.length, 0);
    assert.equal(repeatedSweep.patientResponseEscalations.length, 0);
    assert.equal(repeatedSweep.analyticsThresholdAlerts.length, 0);

    const notificationsAfterRepeatedSweep = await notificationService.listNotifications();
    const repeatedThresholdAlerts = notificationsAfterRepeatedSweep.filter(
      (notification) =>
        notification.sourceEventType === "operations.analytics_threshold" &&
        notification.recipientAddress === adminUsername
    );
    assert.equal(repeatedThresholdAlerts.length, thresholdAlertsAfterEnable.length);

    const analytics = await intakeService.getOperationalAnalytics();
    const insuranceSummary = analytics.summaryByFamily.find((entry) => entry.family === "insurance");
    const shipmentSummary = analytics.summaryByFamily.find((entry) => entry.family === "shipment");
    const patientResponseTrend = analytics.trends.find((entry) => entry.family === "patient_response");
    assert.ok(insuranceSummary);
    assert.ok((insuranceSummary?.resolvedLast7Days ?? 0) >= 1);
    assert.equal(typeof insuranceSummary?.resolvedPrevious7Days, "number");
    assert.equal(typeof insuranceSummary?.healthSignal, "string");
    assert.ok(shipmentSummary);
    assert.ok((shipmentSummary?.resolvedLast7Days ?? 0) >= 1);
    assert.ok((analytics.backlog.blockedCount ?? 0) >= 1);
    assert.ok(
      analytics.hotspots.exceptionReasons.some(
        (entry) => entry.family === "outreach" || entry.family === "patient_response"
      )
    );
    assert.ok(patientResponseTrend);
    assert.equal(typeof patientResponseTrend?.openedLast7Days, "number");
    assert.equal(typeof patientResponseTrend?.resolvedLast7Days, "number");
    assert.equal(typeof patientResponseTrend?.openedPrevious7Days, "number");
    assert.equal(typeof patientResponseTrend?.healthSignal, "string");
  });
}

run()
  .then(() => {
    console.log("handoff-flow.test.ts passed");
  })
  .catch((error) => {
    console.error("handoff-flow.test.ts failed");
    console.error(error);
    process.exitCode = 1;
  });

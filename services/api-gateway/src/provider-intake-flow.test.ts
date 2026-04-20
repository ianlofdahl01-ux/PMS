import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { createServer } from "node:net";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

type ApiGatewayModule = typeof import("./index");
type UserServiceModule = typeof import("../../user-service/src/service");
type NotificationServiceModule = typeof import("../../notification-service/src/service");
type EventServiceModule = typeof import("../../event-service/src/service");

const currentDirectory = __dirname;
const compiledExtension = path.extname(__filename) === ".js" ? ".js" : ".ts";

async function getAvailablePort() {
  return await new Promise<number>((resolve, reject) => {
    const probe = createServer();

    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();

      if (!address || typeof address === "string") {
        probe.close();
        reject(new Error("Unable to determine an open port for provider-intake-flow.test.ts"));
        return;
      }

      const { port } = address;
      probe.close((error) => {
        if (error) {
          reject(error);
          return;
        }

        resolve(port);
      });
    });
  });
}

async function withIsolatedWorkspace<T>(
  run: (
    modules: {
      apiGateway: ApiGatewayModule;
      userService: UserServiceModule;
      notificationService: NotificationServiceModule;
      eventService: EventServiceModule;
      apiBaseUrl: string;
    }
  ) => Promise<T>
) {
  const originalCwd = process.cwd();
  const originalEnv = {
    PERSISTENCE_MODE: process.env.PERSISTENCE_MODE,
    EMAIL_PROVIDER_MODE: process.env.EMAIL_PROVIDER_MODE,
    SMS_PROVIDER_MODE: process.env.SMS_PROVIDER_MODE,
    API_BASE_URL: process.env.API_BASE_URL,
    API_PORT: process.env.API_PORT,
    WEB_BASE_URL: process.env.WEB_BASE_URL,
    POSTGRES_URL: process.env.POSTGRES_URL
  };
  const workspaceRoot = await mkdtemp(path.join(os.tmpdir(), "pharmacy-provider-intake-test-"));
  const apiPort = await getAvailablePort();
  const apiBaseUrl = `http://127.0.0.1:${apiPort}`;

  try {
    await mkdir(path.join(workspaceRoot, "data"), { recursive: true });
    process.chdir(workspaceRoot);
    process.env.PERSISTENCE_MODE = "file";
    process.env.EMAIL_PROVIDER_MODE = "console";
    process.env.SMS_PROVIDER_MODE = "console";
    process.env.API_PORT = String(apiPort);
    process.env.API_BASE_URL = apiBaseUrl;
    process.env.WEB_BASE_URL = "http://localhost:3000";
    delete process.env.POSTGRES_URL;

    const apiGateway = (await import(
      `${pathToFileURL(path.join(currentDirectory, `index${compiledExtension}`)).href}?t=${Date.now()}`
    )) as ApiGatewayModule;
    const userService = (await import(
      `${pathToFileURL(path.join(currentDirectory, `../../user-service/src/service${compiledExtension}`)).href}?t=${Date.now()}`
    )) as UserServiceModule;
    const notificationService = (await import(
      `${pathToFileURL(path.join(currentDirectory, `../../notification-service/src/service${compiledExtension}`)).href}?t=${Date.now()}`
    )) as NotificationServiceModule;
    const eventService = (await import(
      `${pathToFileURL(path.join(currentDirectory, `../../event-service/src/service${compiledExtension}`)).href}?t=${Date.now()}`
    )) as EventServiceModule;

    await apiGateway.startServer();

    try {
      return await run({ apiGateway, userService, notificationService, eventService, apiBaseUrl });
    } finally {
      await apiGateway.stopServer();
    }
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

async function postJson(url: string, body: unknown, token?: string) {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: JSON.stringify(body)
  });
  const payload = await response.json();

  return { response, payload };
}

async function patchJson(url: string, body: unknown, token: string) {
  const response = await fetch(url, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify(body)
  });
  const payload = await response.json();

  return { response, payload };
}

async function getJson(url: string, token: string) {
  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`
    }
  });
  const payload = await response.json();

  return { response, payload };
}

async function run() {
  await withIsolatedWorkspace(async ({ userService, notificationService, eventService, apiBaseUrl }) => {
    const intake = await postJson(`${apiBaseUrl}/intake/provider`, {
      firstName: "Morgan",
      lastName: "Patient",
      email: "morgan.patient@example.com",
      phone: "555-0800",
      dateOfBirth: "1988-02-03",
      insurancePayerName: "Aetna",
      insuranceMemberId: "MEM-PROVIDER-001",
      medicationName: "Rosuvastatin 10 mg",
      quantity: 90,
      prescriptionNotes: "Provider-originated intake flow",
      sourceMetadata: {
        originatorRole: "prescriber",
        sourceChannel: "ehr",
        sourceLabel: "Northside Cardiology",
        externalReferenceId: "EHR-ORDER-42",
        receivedBy: "gateway",
        prescriber: {
          prescriberName: "Dr. Elena Singh",
          practiceName: "Northside Cardiology",
          npi: "1234567890",
          email: "dr.singh@exampleclinic.com",
          ehrMailbox: "dr.singh@exampleclinic.com"
        }
      }
    });

    assert.equal(intake.response.status, 201);
    const prescriptionId = intake.payload.prescription.id as string;
    assert.ok(prescriptionId);
    assert.equal(intake.payload.prescription.sourceMetadata.originatorRole, "prescriber");
    assert.equal(intake.payload.prescription.sourceMetadata.sourceChannel, "ehr");
    assert.equal(intake.payload.prescription.sourceMetadata.prescriber.prescriberName, "Dr. Elena Singh");
    assert.equal(intake.payload.prescription.sourceMetadata.prescriber.email, "dr.singh@exampleclinic.com");
    assert.equal(typeof intake.payload.prescription.sourceMetadata.receivedAt, "string");

    const events = await eventService.listDomainEvents();
    assert.ok(
      events.some(
        (event) =>
          event.aggregateId === prescriptionId &&
          event.eventType === "prescription.created"
      )
    );
    assert.ok(
      events.some(
        (event) =>
          event.aggregateId === prescriptionId &&
          event.eventType === "prescription.provider_received" &&
          event.payload.prescriberEmail === "dr.singh@exampleclinic.com"
      )
    );

    const notifications = await notificationService.listNotifications();
    const providerReceipt = notifications.find(
      (notification) =>
        notification.relatedPrescriptionId === prescriptionId &&
        notification.sourceEventType === "prescription.provider_received" &&
        notification.channel === "email" &&
        notification.recipientAddress === "dr.singh@exampleclinic.com"
    );

    assert.ok(providerReceipt);
    assert.match(providerReceipt?.message ?? "", /received prescription/i);
    assert.match(providerReceipt?.message ?? "", /Rosuvastatin 10 mg/i);
    const receiptLink = providerReceipt?.message.match(/\/provider\/status\?token=([A-Za-z0-9._%~-]+)/)?.[1];
    assert.ok(receiptLink);

    const initialProviderStatusLookup = await postJson(`${apiBaseUrl}/provider-prescriptions/lookup`, {
      token: decodeURIComponent(receiptLink ?? "")
    });
    assert.equal(initialProviderStatusLookup.response.status, 200);
    assert.equal(initialProviderStatusLookup.payload.prescription.id, prescriptionId);
    assert.equal(initialProviderStatusLookup.payload.provider.recipientAddress, "dr.singh@exampleclinic.com");
    assert.ok(
      initialProviderStatusLookup.payload.timeline.some(
        (entry: { kind: string }) => entry.kind === "provider_received"
      )
    );

    await userService.createUser({
      username: "provider.followup@example.com",
      displayName: "Provider Followup Pharmacist",
      role: "pharmacist",
      password: "ProviderFollowup123",
      accessScope: "all",
      workflowPermissions: ["queue:view", "prescription:status:update", "audit:view", "events:view", "notifications:view"]
    });

    const login = await postJson(`${apiBaseUrl}/auth/login`, {
      username: "provider.followup@example.com",
      password: "ProviderFollowup123"
    });
    assert.equal(login.response.status, 200);
    const token = login.payload.token as string;

    const claimAssignment = await patchJson(
      `${apiBaseUrl}/prescriptions/${prescriptionId}/assignment`,
      {
        assignedPharmacistUsername: "provider.followup@example.com",
        note: "Owning provider follow-up for this intake."
      },
      token
    );
    assert.equal(claimAssignment.response.status, 200);

    const workflowUpdate = await patchJson(
      `${apiBaseUrl}/prescriptions/${prescriptionId}/workflow-state`,
      {
        workflowState: "blocked",
        reason: "provider_question",
        prescriberIssueSubtype: "clarification_needed",
        note: "Please confirm the intended starting dose."
      },
      token
    );
    assert.equal(workflowUpdate.response.status, 200);

    const notificationsAfterQuestion = await notificationService.listNotifications();
    const providerQuestionNotification = notificationsAfterQuestion.find(
      (notification) =>
        notification.relatedPrescriptionId === prescriptionId &&
        notification.sourceEventType === "prescription.workflow_updated" &&
        notification.channel === "email" &&
        notification.recipientAddress === "dr.singh@exampleclinic.com"
    );

    assert.ok(providerQuestionNotification);
    assert.match(providerQuestionNotification?.message ?? "", /needs prescriber follow-up/i);
    assert.match(providerQuestionNotification?.message ?? "", /starting dose/i);
    const questionLink = providerQuestionNotification?.message.match(/\/provider\/status\?token=([A-Za-z0-9._%~-]+)/)?.[1];
    assert.ok(questionLink);

    const providerReply = await postJson(`${apiBaseUrl}/provider-prescriptions/respond`, {
      token: decodeURIComponent(questionLink ?? ""),
      message: "Confirmed 10 mg nightly. Please proceed and call if any other questions come up."
    });
    assert.equal(providerReply.response.status, 200);

    const providerStatusLookupAfterReply = await postJson(`${apiBaseUrl}/provider-prescriptions/lookup`, {
      token: decodeURIComponent(questionLink ?? "")
    });
    assert.equal(providerStatusLookupAfterReply.response.status, 200);
    assert.ok(
      providerStatusLookupAfterReply.payload.timeline.some(
        (entry: { kind: string; message?: string }) =>
          entry.kind === "provider_response" &&
          entry.message ===
            "Confirmed 10 mg nightly. Please proceed and call if any other questions come up."
      )
    );
    assert.equal(providerStatusLookupAfterReply.payload.prescription.workflowStateReason, "provider_question");

    const queueAfterProviderReply = await getJson(`${apiBaseUrl}/pharmacist/queue`, token);
    assert.equal(queueAfterProviderReply.response.status, 200);
    const providerReplyQueueItem = queueAfterProviderReply.payload.find(
      (item: { prescription: { id: string } }) => item.prescription.id === prescriptionId
    );
    assert.ok(providerReplyQueueItem);
    assert.equal(providerReplyQueueItem.worklist.providerResponseNeedsReview, true);
    assert.equal(
      providerReplyQueueItem.latestProviderResponse.message,
      "Confirmed 10 mg nightly. Please proceed and call if any other questions come up."
    );
    assert.match(providerReplyQueueItem.worklist.reasons.join(" | "), /provider replied and needs pharmacist review/i);

    const notificationsAfterProviderReply = await notificationService.listNotifications();
    const providerReplyNotification = notificationsAfterProviderReply.find(
      (notification) =>
        notification.relatedPrescriptionId === prescriptionId &&
        notification.sourceEventType === "prescription.provider_responded" &&
        notification.channel === "email" &&
        notification.recipientAddress === "provider.followup@example.com"
    );

    assert.ok(providerReplyNotification);
    assert.match(providerReplyNotification?.message ?? "", /provider responded/i);
    assert.match(providerReplyNotification?.message ?? "", /10 mg nightly/i);

    const prescriberResolution = await postJson(
      `${apiBaseUrl}/prescriptions/${prescriptionId}/prescriber-resolution`,
      {
        resolution: "clarification_received",
        channel: "ehr",
        prescriberIssueSubtype: "clarification_needed",
        note: "Confirmed to start at 10 mg nightly."
      },
      token
    );
    assert.equal(prescriberResolution.response.status, 200);

    const notificationsAfterFollowUp = await notificationService.listNotifications();
    const followUpResolutionNotification = notificationsAfterFollowUp.find(
      (notification) =>
        notification.relatedPrescriptionId === prescriptionId &&
        notification.sourceEventType === "prescription.prescriber_resolved" &&
        notification.channel === "email" &&
        notification.recipientAddress === "dr.singh@exampleclinic.com"
    );

    assert.ok(followUpResolutionNotification);
    assert.match(followUpResolutionNotification?.message ?? "", /reviewed your recent update/i);
    assert.match(followUpResolutionNotification?.message ?? "", /clarification received/i);
    assert.match(followUpResolutionNotification?.message ?? "", /next step:/i);
    const resolutionLink = followUpResolutionNotification?.message.match(/\/provider\/status\?token=([A-Za-z0-9._%~-]+)/)?.[1];
    assert.ok(resolutionLink);

    const providerStatusLookupAfterFollowUp = await postJson(`${apiBaseUrl}/provider-prescriptions/lookup`, {
      token: decodeURIComponent(resolutionLink ?? "")
    });
    assert.equal(providerStatusLookupAfterFollowUp.response.status, 200);
    assert.equal(providerStatusLookupAfterFollowUp.payload.prescription.workflowStateReason, undefined);
    assert.equal(providerStatusLookupAfterFollowUp.payload.prescription.prescriberResolution, "clarification_received");
    assert.ok(
      providerStatusLookupAfterFollowUp.payload.timeline.some(
        (entry: { kind: string }) => entry.kind === "provider_question"
      )
    );
    assert.ok(
      providerStatusLookupAfterFollowUp.payload.timeline.some(
        (entry: { kind: string; resolution?: string }) =>
          entry.kind === "provider_resolution" && entry.resolution === "clarification_received"
      )
    );

    const queueAfterResolution = await getJson(`${apiBaseUrl}/pharmacist/queue`, token);
    assert.equal(queueAfterResolution.response.status, 200);
    const resolvedQueueItem = queueAfterResolution.payload.find(
      (item: { prescription: { id: string } }) => item.prescription.id === prescriptionId
    );
    assert.ok(resolvedQueueItem);
    assert.equal(resolvedQueueItem.worklist.providerResponseNeedsReview, false);
  });
}

run()
  .then(() => {
    console.log("provider-intake-flow.test.ts passed");
  })
  .catch((error) => {
    console.error("provider-intake-flow.test.ts failed");
    console.error(error);
    process.exitCode = 1;
  });

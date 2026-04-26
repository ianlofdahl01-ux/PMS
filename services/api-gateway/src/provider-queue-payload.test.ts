import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { createServer } from "node:net";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

type ApiGatewayModule = typeof import("./index");
type UserServiceModule = typeof import("../../user-service/src/service");
type NotificationServiceModule = typeof import("../../notification-service/src/service");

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
        reject(new Error("Unable to determine an open port for provider-queue-payload.test.ts"));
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
  const workspaceRoot = await mkdtemp(path.join(os.tmpdir(), "pharmacy-provider-queue-payload-test-"));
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

    await apiGateway.startServer();

    try {
      return await run({ apiGateway, userService, notificationService, apiBaseUrl });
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

function assertIsoTimestamp(value: unknown): asserts value is string {
  assert.equal(typeof value, "string");
  const timestamp = value as string;
  assert.ok(!Number.isNaN(Date.parse(timestamp)));
}

async function run() {
  await withIsolatedWorkspace(async ({ userService, notificationService, apiBaseUrl }) => {
    const intake = await postJson(`${apiBaseUrl}/intake/provider`, {
      firstName: "Quinn",
      lastName: "Payload",
      email: "quinn.payload@example.com",
      phone: "555-0900",
      dateOfBirth: "1990-07-12",
      insurancePayerName: "Aetna",
      insuranceMemberId: "MEM-PROVIDER-QUEUE-001",
      medicationName: "Rosuvastatin 10 mg",
      quantity: 90,
      prescriptionNotes: "Provider queue payload regression coverage",
      sourceMetadata: {
        originatorRole: "prescriber",
        sourceChannel: "ehr",
        sourceLabel: "Northside Cardiology",
        externalReferenceId: "EHR-QUEUE-42",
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
    const intakeSentAt = intake.payload.prescription.sourceMetadata.receivedAt as string;

    await userService.createUser({
      username: "provider.queue@example.com",
      displayName: "Provider Queue Pharmacist",
      role: "pharmacist",
      password: "ProviderQueue123",
      accessScope: "all",
      workflowPermissions: ["queue:view", "prescription:status:update", "audit:view", "events:view", "notifications:view"]
    });

    const login = await postJson(`${apiBaseUrl}/auth/login`, {
      username: "provider.queue@example.com",
      password: "ProviderQueue123"
    });
    assert.equal(login.response.status, 200);
    const token = login.payload.token as string;

    const claimAssignment = await patchJson(
      `${apiBaseUrl}/prescriptions/${prescriptionId}/assignment`,
      {
        assignedPharmacistUsername: "provider.queue@example.com",
        note: "Owning provider queue follow-up."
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
    const questionLink = providerQuestionNotification?.message.match(/\/provider\/status\?token=([A-Za-z0-9._%~-]+)/)?.[1];
    assert.ok(questionLink);

    const providerReply = await postJson(`${apiBaseUrl}/provider-prescriptions/respond`, {
      token: decodeURIComponent(questionLink ?? ""),
      message: "Confirmed 10 mg nightly. Please proceed."
    });
    assert.equal(providerReply.response.status, 200);

    const queueAfterReply = await getJson(`${apiBaseUrl}/pharmacist/queue`, token);
    assert.equal(queueAfterReply.response.status, 200);
    const queueItemAfterReply = queueAfterReply.payload.find(
      (item: { prescription: { id: string } }) => item.prescription.id === prescriptionId
    );

    assert.ok(queueItemAfterReply);
    assert.ok(queueItemAfterReply.providerLifecycle);
    assert.equal(queueItemAfterReply.providerLifecycle.intakeSentAt, intakeSentAt);
    assert.equal(queueItemAfterReply.providerLifecycle.intakeSourceChannel, "ehr");
    assertIsoTimestamp(queueItemAfterReply.providerLifecycle.clarificationRequestedAt);
    assert.equal(queueItemAfterReply.providerLifecycle.clarificationRequestedBy, "provider.queue@example.com");
    assertIsoTimestamp(queueItemAfterReply.providerLifecycle.latestReplyReceivedAt);
    assert.equal(queueItemAfterReply.providerLifecycle.latestReplyChannel, "provider_portal");
    assert.equal(queueItemAfterReply.providerLifecycle.latestReviewResolvedAt, undefined);
    assert.equal(queueItemAfterReply.providerLifecycle.latestReviewResolvedBy, undefined);
    assert.equal(queueItemAfterReply.providerLifecycle.latestReviewOutcome, undefined);
    assert.ok(
      Date.parse(queueItemAfterReply.providerLifecycle.clarificationRequestedAt) >= Date.parse(intakeSentAt)
    );
    assert.ok(
      Date.parse(queueItemAfterReply.providerLifecycle.latestReplyReceivedAt) >=
        Date.parse(queueItemAfterReply.providerLifecycle.clarificationRequestedAt)
    );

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
    const resolvedAt = prescriberResolution.payload.prescriberResolvedAt as string;

    const queueAfterResolution = await getJson(`${apiBaseUrl}/pharmacist/queue`, token);
    assert.equal(queueAfterResolution.response.status, 200);
    const queueItemAfterResolution = queueAfterResolution.payload.find(
      (item: { prescription: { id: string } }) => item.prescription.id === prescriptionId
    );

    assert.ok(queueItemAfterResolution);
    assert.ok(queueItemAfterResolution.providerLifecycle);
    assert.equal(queueItemAfterResolution.providerLifecycle.intakeSentAt, intakeSentAt);
    assert.equal(queueItemAfterResolution.providerLifecycle.intakeSourceChannel, "ehr");
    assert.equal(
      queueItemAfterResolution.providerLifecycle.clarificationRequestedAt,
      queueItemAfterReply.providerLifecycle.clarificationRequestedAt
    );
    assert.equal(queueItemAfterResolution.providerLifecycle.clarificationRequestedBy, "provider.queue@example.com");
    assert.equal(
      queueItemAfterResolution.providerLifecycle.latestReplyReceivedAt,
      queueItemAfterReply.providerLifecycle.latestReplyReceivedAt
    );
    assert.equal(queueItemAfterResolution.providerLifecycle.latestReplyChannel, "provider_portal");
    assertIsoTimestamp(queueItemAfterResolution.providerLifecycle.latestReviewResolvedAt);
    assert.equal(queueItemAfterResolution.providerLifecycle.latestReviewResolvedBy, "provider.queue@example.com");
    assert.equal(queueItemAfterResolution.providerLifecycle.latestReviewOutcome, "clarification_received");
    assert.ok(
      Date.parse(queueItemAfterResolution.providerLifecycle.latestReviewResolvedAt) >=
        Date.parse(queueItemAfterResolution.providerLifecycle.latestReplyReceivedAt)
    );
    assert.ok(
      Math.abs(Date.parse(queueItemAfterResolution.providerLifecycle.latestReviewResolvedAt) - Date.parse(resolvedAt)) < 1000
    );
  });
}

run()
  .then(() => {
    console.log("provider-queue-payload.test.ts passed");
  })
  .catch((error) => {
    console.error("provider-queue-payload.test.ts failed");
    console.error(error);
    process.exitCode = 1;
  });

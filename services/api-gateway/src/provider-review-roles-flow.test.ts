import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { createServer } from "node:net";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

type ApiGatewayModule = typeof import("./index");
type UserServiceModule = typeof import("../../user-service/src/service");
type NotificationServiceModule = typeof import("../../notification-service/src/service");
type AuditServiceModule = typeof import("../../compliance-audit-service/src/service");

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
        reject(new Error("Unable to determine an open port for provider-review-roles-flow.test.ts"));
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
      auditService: AuditServiceModule;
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
  const workspaceRoot = await mkdtemp(path.join(os.tmpdir(), "pharmacy-provider-review-roles-test-"));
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
    const auditService = (await import(
      `${pathToFileURL(path.join(currentDirectory, `../../compliance-audit-service/src/service${compiledExtension}`)).href}?t=${Date.now()}`
    )) as AuditServiceModule;

    await apiGateway.startServer();

    try {
      return await run({ apiGateway, userService, notificationService, auditService, apiBaseUrl });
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

type PendingProviderReplyCase = {
  prescriptionId: string;
  providerReplyMessage: string;
};

async function createPendingProviderReplyCase(input: {
  apiBaseUrl: string;
  token: string;
  notificationService: NotificationServiceModule;
  label: string;
}) {
  const intake = await postJson(`${input.apiBaseUrl}/intake/provider`, {
    firstName: `${input.label}First`,
    lastName: `${input.label}Last`,
    email: `${input.label.toLowerCase()}.patient@example.com`,
    phone: "555-0999",
    dateOfBirth: "1991-01-15",
    insurancePayerName: "Aetna",
    insuranceMemberId: `MEM-${input.label.toUpperCase()}-001`,
    medicationName: "Rosuvastatin 10 mg",
    quantity: 90,
    prescriptionNotes: `${input.label} provider review role coverage`,
    sourceMetadata: {
      originatorRole: "prescriber",
      sourceChannel: "ehr",
      sourceLabel: "Northside Cardiology",
      externalReferenceId: `EHR-${input.label.toUpperCase()}-42`,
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

  const claimAssignment = await patchJson(
    `${input.apiBaseUrl}/prescriptions/${prescriptionId}/assignment`,
    {
      assignedPharmacistUsername: "provider.reviewer@example.com",
      note: `Owning ${input.label} provider follow-up.`
    },
    input.token
  );
  assert.equal(claimAssignment.response.status, 200);

  const workflowUpdate = await patchJson(
    `${input.apiBaseUrl}/prescriptions/${prescriptionId}/workflow-state`,
    {
      workflowState: "blocked",
      reason: "provider_question",
      prescriberIssueSubtype: "clarification_needed",
      note: `Please confirm the intended starting dose for ${input.label}.`
    },
    input.token
  );
  assert.equal(workflowUpdate.response.status, 200);

  const notifications = await input.notificationService.listNotifications();
  const providerQuestionNotification = notifications.find(
    (notification) =>
      notification.relatedPrescriptionId === prescriptionId &&
      notification.sourceEventType === "prescription.workflow_updated" &&
      notification.channel === "email" &&
      notification.recipientAddress === "dr.singh@exampleclinic.com"
  );

  assert.ok(providerQuestionNotification);
  const questionLink = providerQuestionNotification?.message.match(/\/provider\/status\?token=([A-Za-z0-9._%~-]+)/)?.[1];
  assert.ok(questionLink);

  const providerReplyMessage = `${input.label} confirmed 10 mg nightly.`;
  const providerReply = await postJson(`${input.apiBaseUrl}/provider-prescriptions/respond`, {
    token: decodeURIComponent(questionLink ?? ""),
    message: providerReplyMessage
  });
  assert.equal(providerReply.response.status, 200);

  return {
    prescriptionId,
    providerReplyMessage
  } satisfies PendingProviderReplyCase;
}

async function findQueueItem(apiBaseUrl: string, token: string, prescriptionId: string) {
  const queueResponse = await getJson(`${apiBaseUrl}/pharmacist/queue`, token);
  assert.equal(queueResponse.response.status, 200);

  return queueResponse.payload.find(
    (item: { prescription: { id: string } }) => item.prescription.id === prescriptionId
  );
}

async function run() {
  await withIsolatedWorkspace(async ({ userService, notificationService, auditService, apiBaseUrl }) => {
    await userService.createUser({
      username: "provider.reviewer@example.com",
      displayName: "Provider Review Pharmacist",
      role: "pharmacist",
      password: "ProviderReview123",
      accessScope: "all",
      workflowPermissions: ["queue:view", "prescription:status:update", "audit:view", "events:view", "notifications:view"]
    });

    await userService.createUser({
      username: "ops.admin@example.com",
      displayName: "Operations Admin",
      role: "admin",
      password: "AdminPass123",
      accessScope: "all",
      workflowPermissions: ["queue:view", "prescription:status:update", "audit:view", "events:view", "notifications:view", "users:manage"]
    });

    const pharmacistLogin = await postJson(`${apiBaseUrl}/auth/login`, {
      username: "provider.reviewer@example.com",
      password: "ProviderReview123"
    });
    assert.equal(pharmacistLogin.response.status, 200);
    const pharmacistToken = pharmacistLogin.payload.token as string;

    const adminLogin = await postJson(`${apiBaseUrl}/auth/login`, {
      username: "ops.admin@example.com",
      password: "AdminPass123"
    });
    assert.equal(adminLogin.response.status, 200);
    const adminToken = adminLogin.payload.token as string;

    const pharmacistCase = await createPendingProviderReplyCase({
      apiBaseUrl,
      token: pharmacistToken,
      notificationService,
      label: "pharmacist"
    });
    const adminCase = await createPendingProviderReplyCase({
      apiBaseUrl,
      token: pharmacistToken,
      notificationService,
      label: "admin"
    });

    const pharmacistQueueItem = await findQueueItem(apiBaseUrl, pharmacistToken, pharmacistCase.prescriptionId);
    assert.ok(pharmacistQueueItem);
    assert.equal(pharmacistQueueItem.worklist.providerResponseNeedsReview, true);
    assert.equal(pharmacistQueueItem.latestProviderResponse.message, pharmacistCase.providerReplyMessage);
    assert.equal(pharmacistQueueItem.providerLifecycle.latestReviewOutcome, undefined);

    const adminVisiblePharmacistCase = await findQueueItem(apiBaseUrl, adminToken, pharmacistCase.prescriptionId);
    assert.ok(adminVisiblePharmacistCase);
    assert.equal(adminVisiblePharmacistCase.worklist.providerResponseNeedsReview, true);
    assert.equal(
      adminVisiblePharmacistCase.providerLifecycle.latestReplyReceivedAt,
      pharmacistQueueItem.providerLifecycle.latestReplyReceivedAt
    );

    const adminQueueItem = await findQueueItem(apiBaseUrl, adminToken, adminCase.prescriptionId);
    assert.ok(adminQueueItem);
    assert.equal(adminQueueItem.worklist.providerResponseNeedsReview, true);
    assert.equal(adminQueueItem.latestProviderResponse.message, adminCase.providerReplyMessage);
    assert.equal(adminQueueItem.providerLifecycle.latestReviewOutcome, undefined);

    const pharmacistReview = await postJson(
      `${apiBaseUrl}/prescriptions/${pharmacistCase.prescriptionId}/prescriber-resolution`,
      {
        resolution: "clarification_received",
        prescriberIssueSubtype: "clarification_needed",
        note: `Reviewed provider secure update: ${pharmacistCase.providerReplyMessage}`
      },
      pharmacistToken
    );
    assert.equal(pharmacistReview.response.status, 200);

    const pharmacistCaseAfterPharmacistReview = await findQueueItem(apiBaseUrl, pharmacistToken, pharmacistCase.prescriptionId);
    assert.ok(pharmacistCaseAfterPharmacistReview);
    assert.equal(pharmacistCaseAfterPharmacistReview.worklist.providerResponseNeedsReview, false);
    assert.equal(
      pharmacistCaseAfterPharmacistReview.providerLifecycle.latestReviewResolvedBy,
      "provider.reviewer@example.com"
    );
    assert.equal(
      pharmacistCaseAfterPharmacistReview.providerLifecycle.latestReviewOutcome,
      "clarification_received"
    );

    const pharmacistCaseSeenByAdminAfterReview = await findQueueItem(apiBaseUrl, adminToken, pharmacistCase.prescriptionId);
    assert.ok(pharmacistCaseSeenByAdminAfterReview);
    assert.equal(pharmacistCaseSeenByAdminAfterReview.worklist.providerResponseNeedsReview, false);

    const adminReview = await postJson(
      `${apiBaseUrl}/prescriptions/${adminCase.prescriptionId}/prescriber-resolution`,
      {
        resolution: "clarification_received",
        prescriberIssueSubtype: "clarification_needed",
        note: `Reviewed provider secure update: ${adminCase.providerReplyMessage}`
      },
      adminToken
    );
    assert.equal(adminReview.response.status, 200);

    const adminCaseAfterAdminReview = await findQueueItem(apiBaseUrl, adminToken, adminCase.prescriptionId);
    assert.ok(adminCaseAfterAdminReview);
    assert.equal(adminCaseAfterAdminReview.worklist.providerResponseNeedsReview, false);
    assert.equal(adminCaseAfterAdminReview.providerLifecycle.latestReviewResolvedBy, "ops.admin@example.com");
    assert.equal(adminCaseAfterAdminReview.providerLifecycle.latestReviewOutcome, "clarification_received");

    const adminCaseSeenByPharmacistAfterReview = await findQueueItem(apiBaseUrl, pharmacistToken, adminCase.prescriptionId);
    assert.ok(adminCaseSeenByPharmacistAfterReview);
    assert.equal(adminCaseSeenByPharmacistAfterReview.worklist.providerResponseNeedsReview, false);

    const auditEntries = await auditService.listAuditEvents();
    const pharmacistAudit = auditEntries.find(
      (entry) =>
        entry.targetId === pharmacistCase.prescriptionId &&
        entry.action === "prescription.prescriber_resolved" &&
        entry.actorId === "provider.reviewer@example.com"
    );
    const adminAudit = auditEntries.find(
      (entry) =>
        entry.targetId === adminCase.prescriptionId &&
        entry.action === "prescription.prescriber_resolved" &&
        entry.actorId === "ops.admin@example.com"
    );

    assert.ok(pharmacistAudit);
    assert.equal(pharmacistAudit.actorRole, "pharmacist");
    assert.match(pharmacistAudit.details.note ?? "", /Reviewed provider secure update/i);

    assert.ok(adminAudit);
    assert.equal(adminAudit.actorRole, "admin");
    assert.match(adminAudit.details.note ?? "", /Reviewed provider secure update/i);
  });
}

run()
  .then(() => {
    console.log("provider-review-roles-flow.test.ts passed");
  })
  .catch((error) => {
    console.error("provider-review-roles-flow.test.ts failed");
    console.error(error);
    process.exitCode = 1;
  });

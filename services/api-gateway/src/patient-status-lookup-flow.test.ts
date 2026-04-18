import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { createServer } from "node:net";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

type ApiGatewayModule = typeof import("./index");
type UserServiceModule = typeof import("../../user-service/src/service");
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
        reject(new Error("Unable to determine an open port for patient-status-lookup-flow.test.ts"));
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
  run: (modules: {
    apiGateway: ApiGatewayModule;
    userService: UserServiceModule;
    eventService: EventServiceModule;
    apiBaseUrl: string;
  }) => Promise<T>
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
  const workspaceRoot = await mkdtemp(path.join(os.tmpdir(), "pharmacy-patient-status-lookup-test-"));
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
    const eventService = (await import(
      `${pathToFileURL(path.join(currentDirectory, `../../event-service/src/service${compiledExtension}`)).href}?t=${Date.now()}`
    )) as EventServiceModule;

    await apiGateway.startServer();

    try {
      return await run({ apiGateway, userService, eventService, apiBaseUrl });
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

async function run() {
  await withIsolatedWorkspace(async ({ userService, eventService, apiBaseUrl }) => {
    const intake = await postJson(`${apiBaseUrl}/intake`, {
      firstName: "Taylor",
      lastName: "Lookup",
      email: "taylor.lookup@example.com",
      phone: "555-0500",
      dateOfBirth: "1988-07-04",
      insurancePayerName: "Cigna",
      insuranceMemberId: "MEM-LOOKUP-001",
      medicationName: "Rosuvastatin 10 mg",
      quantity: 30,
      prescriptionNotes: "Patient status lookup flow"
    });
    assert.equal(intake.response.status, 201);
    const prescriptionId = intake.payload.prescription.id as string;

    await userService.createUser({
      username: "lookup.pharmacist@example.com",
      displayName: "Lookup Pharmacist",
      role: "pharmacist",
      password: "LookupPass123",
      accessScope: "all",
      workflowPermissions: ["queue:view", "prescription:status:update", "audit:view", "events:view", "notifications:view"]
    });

    const login = await postJson(`${apiBaseUrl}/auth/login`, {
      username: "lookup.pharmacist@example.com",
      password: "LookupPass123"
    });
    assert.equal(login.response.status, 200);
    const token = login.payload.token as string;

    const underReview = await patchJson(
      `${apiBaseUrl}/prescriptions/${prescriptionId}/status`,
      {
        status: "under_review",
        note: "Pharmacist started review."
      },
      token
    );
    assert.equal(underReview.response.status, 200);

    const waitingOnPatient = await patchJson(
      `${apiBaseUrl}/prescriptions/${prescriptionId}/workflow-state`,
      {
        workflowState: "paused",
        reason: "patient_response",
        note: "Waiting on the patient to confirm delivery details.",
        patientFacingAsk: "Please confirm whether the package can be left with your front desk after 3 PM.",
        snoozedUntil: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString()
      },
      token
    );
    assert.equal(waitingOnPatient.response.status, 200);
    const patientResponseWorkflowUpdatedAt = waitingOnPatient.payload.workflowStateUpdatedAt as string;

    await eventService.publishDomainEvent({
      eventType: "prescription.patient_response_reminder_sent",
      aggregateType: "prescription",
      aggregateId: prescriptionId,
      payload: {
        prescriptionId,
        patientId: intake.payload.patient.id as string,
        workflowUpdatedAt: patientResponseWorkflowUpdatedAt,
        reminderNumber: 1,
        remindedAt: new Date(Date.now() - 30 * 60 * 1000).toISOString()
      }
    });

    await eventService.publishDomainEvent({
      eventType: "prescription.patient_response_escalated",
      aggregateType: "prescription",
      aggregateId: prescriptionId,
      payload: {
        prescriptionId,
        patientId: intake.payload.patient.id as string,
        workflowUpdatedAt: patientResponseWorkflowUpdatedAt,
        reminderCount: 1,
        escalatedAt: new Date(Date.now() - 15 * 60 * 1000).toISOString()
      }
    });

    const patientReply = await postJson(`${apiBaseUrl}/prescriptions/${prescriptionId}/patient-response`, {
      message: "My delivery address is confirmed."
    });
    assert.equal(patientReply.response.status, 200);

    const lookupAfterPatientReply = await postJson(`${apiBaseUrl}/patient-prescriptions/lookup`, {
      prescriptionId,
      dateOfBirth: "1988-07-04"
    });
    assert.equal(lookupAfterPatientReply.response.status, 200);
    assert.equal(lookupAfterPatientReply.payload.prescription.workflowState, "pending");
    assert.equal(lookupAfterPatientReply.payload.prescription.workflowStateReason, undefined);
    assert.equal(lookupAfterPatientReply.payload.prescription.patientFacingAsk, undefined);
    assert.equal(
      lookupAfterPatientReply.payload.timeline[lookupAfterPatientReply.payload.timeline.length - 1]?.kind,
      "patient_response"
    );
    assert.equal(
      lookupAfterPatientReply.payload.timeline[lookupAfterPatientReply.payload.timeline.length - 1]?.message,
      "My delivery address is confirmed."
    );

    const refillRequest = await postJson(`${apiBaseUrl}/prescriptions/${prescriptionId}/refill-request`, {
      dateOfBirth: "1988-07-04",
      quantity: 60,
      note: "Please align this refill with my next shipment."
    });
    assert.equal(refillRequest.response.status, 200);

    const shipped = await patchJson(
      `${apiBaseUrl}/prescriptions/${prescriptionId}/status`,
      {
        status: "shipped",
        note: "Shipment handed off to UPS.",
        shipmentCarrier: "UPS",
        trackingNumber: "1ZLOOKUPTEST",
        estimatedDeliveryDate: "2026-04-21"
      },
      token
    );
    assert.equal(shipped.response.status, 200);

    const carrierOutreach = await postJson(
      `${apiBaseUrl}/prescriptions/${prescriptionId}/carrier-outreach`,
      {
        shipmentIssueSubtype: "delivery_failed",
        channel: "carrier_portal",
        note: "Carrier portal shows a failed delivery scan and a redelivery request was submitted."
      },
      token
    );
    assert.equal(carrierOutreach.response.status, 200);

    const shipmentResolution = await postJson(
      `${apiBaseUrl}/prescriptions/${prescriptionId}/shipment-resolution`,
      {
        shipmentIssueSubtype: "delivery_failed",
        resolution: "patient_action_required",
        channel: "carrier_portal",
        note: "Carrier needs updated delivery instructions.",
        patientFacingAsk: "Please confirm the safest delivery instructions and whether someone can sign tomorrow."
      },
      token
    );
    assert.equal(shipmentResolution.response.status, 200);

    const shipmentProgress = await postJson(
      `${apiBaseUrl}/prescriptions/${prescriptionId}/shipment-progress`,
      {
        shipmentProgress: "in_transit",
        note: "Package accepted by carrier."
      },
      token
    );
    assert.equal(shipmentProgress.response.status, 200);

    const verifiedLookup = await postJson(`${apiBaseUrl}/patient-prescriptions/lookup`, {
      prescriptionId,
      dateOfBirth: "1988-07-04"
    });
    assert.equal(verifiedLookup.response.status, 200);
    assert.equal(verifiedLookup.payload.prescription.id, prescriptionId);
    assert.equal(verifiedLookup.payload.patient.lastName, "Lookup");
    assert.equal(
      verifiedLookup.payload.prescription.patientFacingAsk,
      "Please confirm the safest delivery instructions and whether someone can sign tomorrow."
    );
    assert.ok(
      verifiedLookup.payload.timeline.some(
        (entry: { kind: string; title: string }) =>
          entry.kind === "refill_requested" && entry.title === "Refill requested"
      )
    );
    assert.ok(
      verifiedLookup.payload.timeline.some(
        (entry: { kind: string; title: string }) =>
          entry.kind === "shipment_progress" && entry.title === "In Transit"
      )
    );
    assert.ok(
      verifiedLookup.payload.timeline.some(
        (entry: { kind: string; title: string }) =>
          entry.kind === "carrier_outreach" && entry.title === "Carrier outreach logged"
      )
    );
    assert.ok(
      verifiedLookup.payload.timeline.some(
        (entry: { kind: string; title: string }) =>
          entry.kind === "shipment_resolution" && entry.title === "Patient Action Required update"
      )
    );
    assert.ok(
      verifiedLookup.payload.timeline.some(
        (entry: { kind: string; title: string; responseKind?: string }) =>
          entry.kind === "patient_response" &&
          entry.title === "Patient response received" &&
          entry.responseKind === "patient_response"
      )
    );
    assert.ok(
      verifiedLookup.payload.timeline.some(
        (entry: { kind: string; title: string }) =>
          entry.kind === "patient_response_reminder" && entry.title === "Reminder 1 sent"
      )
    );
    assert.ok(
      verifiedLookup.payload.timeline.some(
        (entry: { kind: string; title: string }) =>
          entry.kind === "patient_response_escalated" && entry.title === "Follow-up escalated"
      )
    );

    const invalidLookup = await postJson(`${apiBaseUrl}/patient-prescriptions/lookup`, {
      prescriptionId,
      dateOfBirth: "1980-01-01"
    });
    assert.equal(invalidLookup.response.status, 400);
    assert.equal(invalidLookup.payload.error, "Date of birth does not match this prescription.");

    const timelineResponse = await fetch(`${apiBaseUrl}/prescriptions/${prescriptionId}/timeline`);
    assert.equal(timelineResponse.status, 200);
    const timelinePayload = await timelineResponse.json();
    assert.ok(Array.isArray(timelinePayload.timeline));
    assert.ok(timelinePayload.timeline.length >= 5);

    const shipmentInput = await postJson(`${apiBaseUrl}/intake`, {
      firstName: "Jordan",
      lastName: "Shipment",
      email: "jordan.shipment@example.com",
      phone: "555-0600",
      dateOfBirth: "1992-03-11",
      insurancePayerName: "Aetna",
      insuranceMemberId: "MEM-SHIP-001",
      medicationName: "Dupilumab 300 mg",
      quantity: 2,
      prescriptionNotes: "Shipment patient follow-up flow"
    });
    assert.equal(shipmentInput.response.status, 201);
    const shipmentPrescriptionId = shipmentInput.payload.prescription.id as string;

    const shippedForFollowUp = await patchJson(
      `${apiBaseUrl}/prescriptions/${shipmentPrescriptionId}/status`,
      {
        status: "shipped",
        note: "Shipment handed off to UPS.",
        shipmentCarrier: "UPS",
        trackingNumber: "1ZSHIPMENTFLOW",
        estimatedDeliveryDate: "2026-04-22"
      },
      token
    );
    assert.equal(shippedForFollowUp.response.status, 200);

    const shipmentNeedsPatient = await postJson(
      `${apiBaseUrl}/prescriptions/${shipmentPrescriptionId}/shipment-resolution`,
      {
        shipmentIssueSubtype: "delivery_failed",
        resolution: "patient_action_required",
        channel: "carrier_portal",
        note: "Carrier needs updated delivery instructions.",
        patientFacingAsk: "Please confirm the gate code and whether someone can sign tomorrow."
      },
      token
    );
    assert.equal(shipmentNeedsPatient.response.status, 200);

    const shipmentReply = await postJson(`${apiBaseUrl}/prescriptions/${shipmentPrescriptionId}/patient-response`, {
      message: "Use gate code 2468 and my concierge can sign tomorrow afternoon."
    });
    assert.equal(shipmentReply.response.status, 200);
    assert.equal(shipmentReply.payload.workflowState, "pending");
    assert.equal(shipmentReply.payload.workflowStateReason, undefined);

    const shipmentLookupAfterReply = await postJson(`${apiBaseUrl}/patient-prescriptions/lookup`, {
      prescriptionId: shipmentPrescriptionId,
      dateOfBirth: "1992-03-11"
    });
    assert.equal(shipmentLookupAfterReply.response.status, 200);
    assert.ok(
      shipmentLookupAfterReply.payload.timeline.some(
        (entry: { kind: string; title: string; responseKind?: string; message?: string }) =>
          entry.kind === "patient_response" &&
          entry.title === "Delivery confirmation received" &&
          entry.responseKind === "shipment_confirmation" &&
          entry.message === "Use gate code 2468 and my concierge can sign tomorrow afternoon."
      )
    );

    const paymentInput = await postJson(`${apiBaseUrl}/intake`, {
      firstName: "Casey",
      lastName: "Payment",
      email: "casey.payment@example.com",
      phone: "555-0700",
      dateOfBirth: "1985-09-19",
      insurancePayerName: "UnitedHealthcare",
      insuranceMemberId: "MEM-PAY-001",
      medicationName: "Semaglutide 1 mg",
      quantity: 1,
      prescriptionNotes: "Payment outreach patient follow-up flow"
    });
    assert.equal(paymentInput.response.status, 201);
    const paymentPrescriptionId = paymentInput.payload.prescription.id as string;

    const paymentOutreach = await patchJson(
      `${apiBaseUrl}/prescriptions/${paymentPrescriptionId}/workflow-state`,
      {
        workflowState: "blocked",
        reason: "payment_outreach",
        note: "Waiting on updated card details from the patient.",
        patientFacingAsk: "Please confirm the best phone number and time for payment follow-up."
      },
      token
    );
    assert.equal(paymentOutreach.response.status, 200);

    const paymentReply = await postJson(`${apiBaseUrl}/prescriptions/${paymentPrescriptionId}/patient-response`, {
      message: "Call me at 555-0700 after 4 PM and I can provide the new HSA card."
    });
    assert.equal(paymentReply.response.status, 200);
    assert.equal(paymentReply.payload.workflowState, "pending");
    assert.equal(paymentReply.payload.workflowStateReason, undefined);

    const paymentLookupAfterReply = await postJson(`${apiBaseUrl}/patient-prescriptions/lookup`, {
      prescriptionId: paymentPrescriptionId,
      dateOfBirth: "1985-09-19"
    });
    assert.equal(paymentLookupAfterReply.response.status, 200);
    assert.ok(
      paymentLookupAfterReply.payload.timeline.some(
        (entry: { kind: string; title: string; responseKind?: string; message?: string }) =>
          entry.kind === "patient_response" &&
          entry.title === "Payment update received" &&
          entry.responseKind === "payment_follow_up" &&
          entry.message === "Call me at 555-0700 after 4 PM and I can provide the new HSA card."
      )
    );
  });
}

run()
  .then(() => {
    console.log("patient-status-lookup-flow.test.ts passed");
  })
  .catch((error) => {
    console.error("patient-status-lookup-flow.test.ts failed");
    console.error(error);
    process.exitCode = 1;
  });

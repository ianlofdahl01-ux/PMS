import assert from "node:assert/strict";
import { buildCurrentPatientAction } from "./action-required.mjs";

function run(name, fn) {
  try {
    fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}`);
    throw error;
  }
}

function buildStatusView() {
  return {
    prescription: {
      id: "rx-123",
      patientId: "pt-123",
      medicationName: "Test Medication",
      quantity: 30,
      status: "payment_pending",
      createdAt: "2026-04-01T10:00:00.000Z",
      notes: "Use as directed.",
      workflowState: "paused",
      workflowStateReason: "patient_response",
      workflowStateUpdatedAt: "2026-04-05T12:00:00.000Z",
      patientFacingAsk: undefined
    },
    patient: {
      id: "pt-123",
      firstName: "Taylor",
      lastName: "Lookup",
      email: "taylor@example.com",
      phone: "555-0100",
      dateOfBirth: "1990-01-01",
      insurancePayerName: "ACME Health",
      insuranceMemberId: "member-1",
      insuranceGroupNumber: "group-1",
      notificationPreferences: {
        emailEnabled: true,
        smsEnabled: true
      }
    },
    history: [],
    timeline: [
      {
        kind: "workflow",
        occurredAt: "2026-04-05T12:00:00.000Z",
        title: "Patient response needed",
        description: "The pharmacy team still needs one more response from you.",
        workflowState: "paused",
        reason: "patient_response",
        note: "Please confirm your delivery address."
      }
    ]
  };
}

run("buildCurrentPatientAction creates a reply card for patient response holds", () => {
  const action = buildCurrentPatientAction(buildStatusView());

  assert.equal(action?.kind, "patient_response");
  assert.equal(action?.title, "Respond to the pharmacy team");
  assert.equal(action?.timelineChapter, "progress");
  assert.match(action?.detail ?? "", /confirm your delivery address/i);
  assert.equal(action?.submitLabel, "Send response");
});

run("buildCurrentPatientAction creates a shipment confirmation card when recovery needs patient input", () => {
  const statusView = buildStatusView();
  statusView.prescription.workflowStateReason = "shipment_exception";
  statusView.prescription.shipmentResolution = "patient_action_required";
  statusView.prescription.shipmentResolutionNote = "Carrier needs gate code confirmation.";
  statusView.prescription.patientFacingAsk = "Please send the gate code and safest drop-off instructions for the driver.";
  statusView.timeline = [
    {
      kind: "shipment_resolution",
      occurredAt: "2026-04-06T10:00:00.000Z",
      title: "Patient Action Required update",
      description: "The pharmacy team recorded a shipment recovery update.",
      resolution: "patient_action_required",
      note: "Carrier requested updated delivery instructions."
    }
  ];

  const action = buildCurrentPatientAction(statusView);

  assert.equal(action?.kind, "shipment_confirmation");
  assert.equal(action?.timelineChapter, "shipment_recovery");
  assert.match(action?.summary ?? "", /delivery confirmation/i);
  assert.match(action?.detail ?? "", /gate code and safest drop-off instructions/i);
  assert.equal(action?.submitLabel, "Send delivery confirmation");
});

run("buildCurrentPatientAction creates a payment follow-up card for payment outreach holds", () => {
  const statusView = buildStatusView();
  statusView.prescription.workflowStateReason = "payment_outreach";
  statusView.prescription.workflowStateNote = "Please confirm whether you want to use the new HSA card.";
  statusView.prescription.patientFacingAsk =
    "Reply with the best phone number and time to confirm your updated HSA card details.";
  statusView.timeline = [
    {
      kind: "workflow",
      occurredAt: "2026-04-07T10:00:00.000Z",
      title: "Payment update",
      description: "Payment details still need to be confirmed.",
      workflowState: "blocked",
      reason: "payment_outreach",
      note: "Waiting on updated card details."
    }
  ];

  const action = buildCurrentPatientAction(statusView);

  assert.equal(action?.kind, "payment_follow_up");
  assert.equal(action?.timelineChapter, "progress");
  assert.match(action?.title ?? "", /payment details/i);
  assert.match(action?.detail ?? "", /best phone number and time/i);
});

run("buildCurrentPatientAction swaps to a received card after the patient reply is submitted", () => {
  const statusView = buildStatusView();
  statusView.prescription.workflowState = "pending";
  statusView.prescription.workflowStateReason = undefined;
  statusView.timeline = [
    {
      kind: "workflow",
      occurredAt: "2026-04-05T12:00:00.000Z",
      title: "Patient response needed",
      description: "The pharmacy team still needs one more response from you.",
      workflowState: "paused",
      reason: "patient_response",
      note: "Please confirm your delivery address."
    },
    {
      kind: "patient_response",
      occurredAt: "2026-04-05T12:30:00.000Z",
      title: "Patient response received",
      description: "Your response was sent to the pharmacy team for review.",
      responseKind: "patient_response",
      message: "My delivery address is confirmed."
    }
  ];

  const action = buildCurrentPatientAction(statusView);

  assert.equal(action?.kind, "response_received");
  assert.equal(action?.timelineChapter, "progress");
  assert.match(action?.summary ?? "", /response was received/i);
  assert.match(action?.detail ?? "", /reviewing your update/i);
  assert.equal(action?.responseReceived, "My delivery address is confirmed.");
});

run("buildCurrentPatientAction shows a delivery confirmation acknowledgement after shipment recovery reply", () => {
  const statusView = buildStatusView();
  statusView.prescription.workflowState = "pending";
  statusView.prescription.workflowStateReason = undefined;
  statusView.timeline = [
    {
      kind: "shipment_resolution",
      occurredAt: "2026-04-06T10:00:00.000Z",
      title: "Patient Action Required update",
      description: "The pharmacy team recorded a shipment recovery update.",
      resolution: "patient_action_required",
      note: "Carrier requested updated delivery instructions."
    },
    {
      kind: "patient_response",
      occurredAt: "2026-04-06T10:30:00.000Z",
      title: "Delivery confirmation received",
      description: "Your delivery confirmation was sent to the pharmacy team for review.",
      responseKind: "shipment_confirmation",
      message: "Use gate code 2468 and leave it with the concierge."
    }
  ];

  const action = buildCurrentPatientAction(statusView);

  assert.equal(action?.kind, "response_received");
  assert.equal(action?.title, "Delivery confirmation received");
  assert.equal(action?.timelineChapter, "shipment_recovery");
  assert.match(action?.summary ?? "", /delivery confirmation was received/i);
  assert.equal(action?.responseReceived, "Use gate code 2468 and leave it with the concierge.");
});

run("buildCurrentPatientAction shows a payment acknowledgement after payment follow-up reply", () => {
  const statusView = buildStatusView();
  statusView.prescription.workflowState = "pending";
  statusView.prescription.workflowStateReason = undefined;
  statusView.timeline = [
    {
      kind: "workflow",
      occurredAt: "2026-04-07T10:00:00.000Z",
      title: "Payment update",
      description: "Payment details still need to be confirmed.",
      workflowState: "blocked",
      reason: "payment_outreach",
      note: "Waiting on updated card details."
    },
    {
      kind: "patient_response",
      occurredAt: "2026-04-07T10:30:00.000Z",
      title: "Payment update received",
      description: "Your payment update was sent to the pharmacy team for review.",
      responseKind: "payment_follow_up",
      message: "Call me after 4 PM to confirm my new HSA card."
    }
  ];

  const action = buildCurrentPatientAction(statusView);

  assert.equal(action?.kind, "response_received");
  assert.equal(action?.title, "Payment update received");
  assert.equal(action?.timelineChapter, "progress");
  assert.match(action?.summary ?? "", /payment update was received/i);
  assert.equal(action?.responseReceived, "Call me after 4 PM to confirm my new HSA card.");
});

run("buildCurrentPatientAction returns null when there is no supported patient action", () => {
  const statusView = buildStatusView();
  statusView.prescription.workflowStateReason = "shipment_exception";
  statusView.prescription.shipmentResolution = "redelivery_scheduled";
  statusView.timeline = [];

  assert.equal(buildCurrentPatientAction(statusView), null);
});

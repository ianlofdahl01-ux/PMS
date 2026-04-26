import assert from "node:assert/strict";
import {
  buildPriorityTimelineFocus,
  buildStatusPageHref,
  buildTimelineBadge,
  buildTimelineChapterSummary,
  buildTimelineChapters,
  buildTimelineHighlights,
  buildTimelineMeta,
  buildTimelineShortTitle,
  isTimelineChapterId
} from "./timeline.mjs";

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
      status: "shipped",
      createdAt: "2026-04-01T10:00:00.000Z",
      notes: "Use as directed.",
      workflowState: "blocked",
      workflowStateReason: "shipment_exception",
      workflowStateUpdatedAt: "2026-04-05T12:00:00.000Z",
      patientFacingAsk: undefined,
      refillRequestStatus: "requested",
      refillRequestedAt: "2026-04-04T12:00:00.000Z",
      refillRequestedQuantity: 30,
      shipmentProgress: "out_for_delivery",
      shipmentProgressUpdatedAt: "2026-04-06T09:00:00.000Z"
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
    history: [
      {
        status: "received",
        occurredAt: "2026-04-01T10:00:00.000Z"
      },
      {
        status: "shipped",
        occurredAt: "2026-04-03T10:00:00.000Z"
      }
    ],
    timeline: [
      {
        kind: "status",
        occurredAt: "2026-04-01T10:00:00.000Z",
        title: "Prescription received",
        description: "We received your prescription request.",
        status: "received"
      },
      {
        kind: "workflow",
        occurredAt: "2026-04-05T12:00:00.000Z",
        title: "Shipment issue update",
        description: "The pharmacy team is working through a delivery problem.",
        workflowState: "blocked",
        reason: "shipment_exception",
        note: "Carrier reported a failed delivery attempt."
      },
      {
        kind: "refill_requested",
        occurredAt: "2026-04-04T12:00:00.000Z",
        title: "Refill requested",
        description: "A refill request for quantity 30 was sent to the pharmacy team.",
        quantity: 30,
        note: "Need the next refill before travel."
      },
      {
        kind: "shipment_progress",
        occurredAt: "2026-04-06T09:00:00.000Z",
        title: "Out For Delivery",
        description: "Your prescription is out for delivery.",
        shipmentProgress: "out_for_delivery"
      },
      {
        kind: "carrier_outreach",
        occurredAt: "2026-04-06T08:00:00.000Z",
        title: "Carrier outreach logged",
        description: "The pharmacy team contacted the delivery carrier to keep this shipment moving.",
        channel: "phone",
        note: "Requested redelivery window."
      },
      {
        kind: "shipment_resolution",
        occurredAt: "2026-04-06T10:00:00.000Z",
        title: "Redelivery Scheduled update",
        description: "The pharmacy team recorded a shipment recovery update.",
        resolution: "redelivery_scheduled",
        channel: "phone",
        note: "Carrier confirmed tomorrow delivery."
      }
    ]
  };
}

run("buildTimelineChapters groups entries by chapter and keeps newest first", () => {
  const chapters = buildTimelineChapters(buildStatusView());

  assert.deepEqual(chapters.map((chapter) => chapter.id), [
    "progress",
    "refill",
    "shipment_recovery",
    "delivery"
  ]);
  assert.equal(chapters[2]?.entries[0]?.kind, "shipment_resolution");
  assert.equal(chapters[2]?.highlighted, true);
  assert.equal(chapters[1]?.highlighted, true);
});

run("buildTimelineHighlights uses compact labels and badges", () => {
  const chapters = buildTimelineChapters(buildStatusView());
  const highlights = buildTimelineHighlights(chapters, (value) => value);
  const shipmentRecovery = highlights.find((highlight) => highlight.eyebrow === "Shipment recovery");

  assert.equal(shipmentRecovery?.badge, "Redelivery Scheduled");
  assert.equal(shipmentRecovery?.title, "Redelivery Scheduled");
  assert.match(shipmentRecovery?.meta ?? "", /Latest recovery step: Redelivery Scheduled\./);
});

run("buildTimelineChapterSummary gives refill and shipment recovery a chapter story", () => {
  const chapters = buildTimelineChapters(buildStatusView());
  const refillChapter = chapters.find((chapter) => chapter.id === "refill");
  const shipmentRecoveryChapter = chapters.find((chapter) => chapter.id === "shipment_recovery");
  const deliveryChapter = chapters.find((chapter) => chapter.id === "delivery");
  const progressChapter = chapters.find((chapter) => chapter.id === "progress");
  const formatDateTime = (value) => `formatted:${value}`;

  const refillSummary = refillChapter ? buildTimelineChapterSummary(refillChapter, buildStatusView().prescription, formatDateTime) : null;
  const shipmentRecoverySummary = shipmentRecoveryChapter
    ? buildTimelineChapterSummary(shipmentRecoveryChapter, buildStatusView().prescription, formatDateTime)
    : null;
  const deliverySummary = deliveryChapter ? buildTimelineChapterSummary(deliveryChapter, buildStatusView().prescription, formatDateTime) : null;
  const progressSummary = progressChapter ? buildTimelineChapterSummary(progressChapter, buildStatusView().prescription, formatDateTime) : null;

  assert.equal(refillSummary?.currentIssue, "Refill waiting for pharmacy review");
  assert.match(refillSummary?.latestAction ?? "", /Refill requested on formatted:/);
  assert.match(refillSummary?.nextStep ?? "", /still needs to review/);
  assert.equal(refillSummary?.requiresPatientAction, false);
  assert.equal(shipmentRecoverySummary?.currentIssue, "A new delivery attempt has been scheduled.");
  assert.match(shipmentRecoverySummary?.latestAction ?? "", /Redelivery Scheduled on formatted:/);
  assert.equal(shipmentRecoverySummary?.requiresPatientAction, false);
  assert.equal(deliverySummary?.currentIssue, "The package is on the vehicle for delivery.");
  assert.match(deliverySummary?.latestAction ?? "", /Out For Delivery on formatted:/i);
  assert.match(deliverySummary?.nextStep ?? "", /final delivered confirmation/);
  assert.equal(deliverySummary?.requiresPatientAction, false);
  assert.equal(progressSummary?.currentIssue, "A delivery issue is interrupting shipment progress.");
  assert.match(progressSummary?.latestAction ?? "", /Delivery issue update on formatted:/i);
  assert.match(progressSummary?.nextStep ?? "", /shipment recovery/);
  assert.equal(progressSummary?.requiresPatientAction, false);
});

run("buildTimelineBadge and short title produce scan-friendly refill and workflow labels", () => {
  const statusView = buildStatusView();
  const workflowEntry = statusView.timeline.find((entry) => entry.kind === "workflow");
  const refillEntry = statusView.timeline.find((entry) => entry.kind === "refill_requested");

  assert.equal(workflowEntry ? buildTimelineBadge(workflowEntry) : "", "Delivery issue");
  assert.equal(refillEntry ? buildTimelineShortTitle(refillEntry) : "", "Refill requested");
});

run("buildPriorityTimelineFocus picks the highest-priority active chapter", () => {
  const chapters = buildTimelineChapters(buildStatusView());
  const priorityFocus = buildPriorityTimelineFocus(chapters, buildStatusView().prescription, (value) => `formatted:${value}`);

  assert.equal(priorityFocus?.chapterId, "shipment_recovery");
  assert.equal(priorityFocus?.chapterTitle, "Shipment recovery");
  assert.equal(priorityFocus?.badge, "Redelivery Scheduled");
  assert.match(priorityFocus?.currentIssue ?? "", /delivery attempt has been scheduled/i);
  assert.match(priorityFocus?.latestAction ?? "", /formatted:/);
  assert.equal(priorityFocus?.requiresPatientAction, false);
});

run("buildPriorityTimelineFocus flags patient action when the active chapter needs a reply", () => {
  const statusView = buildStatusView();
  statusView.timeline = [
    {
      kind: "workflow",
      occurredAt: "2026-04-07T10:00:00.000Z",
      title: "Patient response needed",
      description: "The pharmacy team still needs one more response from you.",
      workflowState: "paused",
      reason: "patient_response",
      note: "Need confirmation of the delivery address."
    }
  ];

  const chapters = buildTimelineChapters(statusView);
  const priorityFocus = buildPriorityTimelineFocus(chapters, statusView.prescription, (value) => `formatted:${value}`);

  assert.equal(priorityFocus?.chapterId, "progress");
  assert.equal(priorityFocus?.requiresPatientAction, true);
  assert.match(priorityFocus?.latestAction ?? "", /formatted:/);
  assert.match(priorityFocus?.currentIssue ?? "", /still needs information from you/i);
  assert.match(priorityFocus?.nextStep ?? "", /reply below|contact the pharmacy team directly/i);
});

run("buildTimelineChapterSummary prefers the structured patient ask for action-required chapters", () => {
  const statusView = buildStatusView();
  statusView.prescription.patientFacingAsk =
    "Confirm whether the courier should leave the package with building security after 5 PM.";
  statusView.timeline = [
    {
      kind: "shipment_resolution",
      occurredAt: "2026-04-07T10:00:00.000Z",
      title: "Patient Action Required update",
      description: "The pharmacy team recorded a shipment recovery update.",
      resolution: "patient_action_required",
      note: "Carrier needs updated delivery instructions."
    }
  ];

  const chapter = buildTimelineChapters(statusView)[0];
  const summary = buildTimelineChapterSummary(chapter, statusView.prescription);

  assert.equal(summary?.requiresPatientAction, true);
  assert.match(summary?.nextStep ?? "", /building security after 5 PM/i);
});

run("buildTimelineChapterSummary shows received copy after a patient reply", () => {
  const statusView = buildStatusView();
  statusView.prescription.workflowState = "pending";
  statusView.prescription.workflowStateReason = undefined;
  statusView.timeline = [
    {
      kind: "workflow",
      occurredAt: "2026-04-07T10:00:00.000Z",
      title: "Patient response needed",
      description: "The pharmacy team still needs one more response from you.",
      workflowState: "paused",
      reason: "patient_response",
      note: "Need confirmation of the delivery address."
    },
    {
      kind: "patient_response",
      occurredAt: "2026-04-07T10:30:00.000Z",
      title: "Patient response received",
      description: "Your response was sent to the pharmacy team for review.",
      responseKind: "patient_response",
      message: "My delivery address is confirmed."
    }
  ];

  const chapter = buildTimelineChapters(statusView)[0];
  const summary = buildTimelineChapterSummary(chapter, statusView.prescription);

  assert.equal(summary?.requiresPatientAction, false);
  assert.equal(summary?.currentIssue, "Your response has been received.");
  assert.match(summary?.nextStep ?? "", /reviewing your update now/i);
});

run("buildTimelineChapterSummary uses shipment and payment labels for patient replies", () => {
  const shipmentEntry = {
    kind: "patient_response",
    occurredAt: "2026-04-07T12:00:00.000Z",
    title: "Delivery confirmation received",
    description: "Your delivery confirmation was sent to the pharmacy team for review.",
    responseKind: "shipment_confirmation",
    message: "Use gate code 2468."
  };
  const paymentEntry = {
    kind: "patient_response",
    occurredAt: "2026-04-07T13:00:00.000Z",
    title: "Payment update received",
    description: "Your payment update was sent to the pharmacy team for review.",
    responseKind: "payment_follow_up",
    message: "Call me after 4 PM."
  };

  assert.equal(buildTimelineBadge(shipmentEntry), "Delivery confirmation");
  assert.equal(buildTimelineShortTitle(shipmentEntry), "Delivery confirmation received");
  assert.match(buildTimelineMeta(shipmentEntry), /received your delivery confirmation/i);
  assert.equal(buildTimelineBadge(paymentEntry), "Payment update");
  assert.equal(buildTimelineShortTitle(paymentEntry), "Payment update received");
  assert.match(buildTimelineMeta(paymentEntry), /received your payment update/i);
});

run("buildTimelineChapterSummary keeps patient action visible for reminder and escalation updates", () => {
  const statusView = buildStatusView();
  statusView.prescription.workflowState = "paused";
  statusView.prescription.workflowStateReason = "patient_response";
  statusView.prescription.patientFacingAsk = "Please confirm whether the package can be left with the front desk.";
  statusView.timeline = [
    {
      kind: "patient_response_escalated",
      occurredAt: "2026-04-07T11:00:00.000Z",
      title: "Follow-up escalated",
      description: "The pharmacy team escalated follow-up after 1 reminder.",
      reminderCount: 1
    },
    {
      kind: "patient_response_reminder",
      occurredAt: "2026-04-07T10:30:00.000Z",
      title: "Reminder 1 sent",
      description: "The pharmacy team sent a reminder asking for your response.",
      reminderNumber: 1
    }
  ];

  const chapter = buildTimelineChapters(statusView)[0];
  const summary = buildTimelineChapterSummary(chapter, statusView.prescription);

  assert.equal(summary?.requiresPatientAction, true);
  assert.equal(summary?.currentIssue, "Your reply is still needed and the request has been escalated.");
  assert.match(summary?.nextStep ?? "", /front desk/i);
  assert.equal(buildTimelineBadge(statusView.timeline[0]), "Escalated");
  assert.equal(buildTimelineShortTitle(statusView.timeline[1]), "Reminder 1 sent");
});

run("buildStatusPageHref preserves context and includes timeline chapter filter", () => {
  const href = buildStatusPageHref({
    prescriptionId: "rx-123",
    patientName: "Taylor Lookup",
    updated: true,
    action: "lookup_verified",
    timelineChapter: "shipment_recovery"
  });

  const url = new URL(href, "http://localhost");

  assert.equal(url.pathname, "/status");
  assert.equal(url.searchParams.get("prescriptionId"), "rx-123");
  assert.equal(url.searchParams.get("patientName"), "Taylor Lookup");
  assert.equal(url.searchParams.get("updated"), "1");
  assert.equal(url.searchParams.get("action"), "lookup_verified");
  assert.equal(url.searchParams.get("timelineChapter"), "shipment_recovery");
});

run("isTimelineChapterId only accepts supported timeline filters", () => {
  assert.equal(isTimelineChapterId("delivery"), true);
  assert.equal(isTimelineChapterId("shipment_recovery"), true);
  assert.equal(isTimelineChapterId("all"), false);
  assert.equal(isTimelineChapterId(undefined), false);
});

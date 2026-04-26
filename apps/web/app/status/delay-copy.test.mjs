import assert from "node:assert/strict";
import { buildDelayCopy } from "./delay-copy.mjs";

function run(name, fn) {
  try {
    fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}`);
    throw error;
  }
}

function formatDateTime(value) {
  return `formatted:${value}`;
}

function buildStatusView() {
  return {
    prescription: {
      workflowState: "blocked",
      workflowStateReason: "clinical_review",
      workflowStateNote: "A pharmacist is reviewing a dosage concern before the prescription can continue."
    }
  };
}

run("buildDelayCopy prefers workflowStateNote when no subtype detail is available", () => {
  const delayCopy = buildDelayCopy(buildStatusView(), formatDateTime);

  assert.equal(delayCopy?.title, "Pharmacist review update");
  assert.match(delayCopy?.detail ?? "", /dosage concern/i);
});

run("buildDelayCopy prefers outreachResolutionNote for unable-to-reach cases", () => {
  const statusView = buildStatusView();
  statusView.prescription.outreachResolution = "unable_to_reach";
  statusView.prescription.outreachResolutionNote = "Please call the pharmacy team at 555-0100 so they can reopen the request.";

  const delayCopy = buildDelayCopy(statusView, formatDateTime);

  assert.equal(delayCopy?.title, "Contact needed");
  assert.match(delayCopy?.detail ?? "", /555-0100/i);
});

run("buildDelayCopy falls back to formatted timestamp when no note is available", () => {
  const statusView = buildStatusView();
  delete statusView.prescription.workflowStateNote;
  statusView.prescription.workflowStateReason = "other";
  statusView.prescription.workflowStateUpdatedAt = "2026-04-18T12:00:00.000Z";

  const delayCopy = buildDelayCopy(statusView, formatDateTime);

  assert.equal(delayCopy?.detail, "Last updated formatted:2026-04-18T12:00:00.000Z.");
});

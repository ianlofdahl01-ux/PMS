import assert from "node:assert/strict";
import { buildNextStepCopy } from "./next-step.mjs";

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
      status: "payment_pending",
      workflowState: "blocked",
      workflowStateReason: "payment_outreach"
    }
  };
}

run("buildNextStepCopy gives payment outreach a patient-action message", () => {
  const nextStep = buildNextStepCopy(buildStatusView());

  assert.equal(nextStep.title, "What you can do");
  assert.match(nextStep.body, /updated payment details/i);
  assert.match(nextStep.body, /move forward again/i);
});

run("buildNextStepCopy gives clinical review a pharmacist-review message", () => {
  const statusView = buildStatusView();
  statusView.prescription.workflowStateReason = "clinical_review";

  const nextStep = buildNextStepCopy(statusView);

  assert.equal(nextStep.title, "What happens next");
  assert.match(nextStep.body, /pharmacist is reviewing/i);
  assert.match(nextStep.body, /next review update/i);
});

run("buildNextStepCopy keeps shipped support copy intact", () => {
  const statusView = buildStatusView();
  statusView.prescription.status = "shipped";
  statusView.prescription.workflowState = "pending";
  statusView.prescription.workflowStateReason = undefined;
  statusView.prescription.trackingNumber = "1ZTEST";

  const nextStep = buildNextStepCopy(statusView);

  assert.equal(nextStep.title, "Delivery support");
  assert.match(nextStep.body, /tracking number/i);
});

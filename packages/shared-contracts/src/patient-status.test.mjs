import assert from "node:assert/strict";
import { buildPatientWorkflowMessage, getPatientDelayCopy, getPatientStatusLabel } from "./patient-status.ts";

function run(name, fn) {
  try {
    fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}`);
    throw error;
  }
}

run("getPatientDelayCopy includes inventory shortage guidance", () => {
  assert.match(
    getPatientDelayCopy({ workflowState: "paused", reason: "inventory_shortage" }) ?? "",
    /supply issue/i
  );
});

run("getPatientDelayCopy includes clinical review guidance", () => {
  assert.match(
    getPatientDelayCopy({ workflowState: "blocked", reason: "clinical_review" }) ?? "",
    /pharmacist is reviewing/i
  );
});

run("buildPatientWorkflowMessage includes generic other guidance with reference id", () => {
  const message = buildPatientWorkflowMessage({
    workflowState: "paused",
    reason: "other",
    prescriptionId: "rx-123"
  });

  assert.match(message ?? "", /active prescription update/i);
  assert.match(message ?? "", /rx-123/i);
});

run("getPatientStatusLabel returns patient-friendly milestone labels", () => {
  assert.equal(getPatientStatusLabel("payment_pending"), "Payment check");
  assert.equal(getPatientStatusLabel("ready_for_fulfillment"), "Ready to fill");
});

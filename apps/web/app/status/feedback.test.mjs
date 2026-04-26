import assert from "node:assert/strict";
import {
  buildStatusErrorHref,
  buildStatusSuccessHref,
  formatStatusErrorMessage,
  formatStatusSuccessMessage
} from "./feedback.mjs";

function run(name, fn) {
  try {
    fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}`);
    throw error;
  }
}

run("buildStatusSuccessHref includes action, updated flag, and trimmed params", () => {
  const href = buildStatusSuccessHref("rx-123", "lookup_verified", {
    patientName: "  Jane Doe  ",
    blank: "   "
  });

  const url = new URL(href, "http://localhost");

  assert.equal(url.pathname, "/status");
  assert.equal(url.searchParams.get("updated"), "1");
  assert.equal(url.searchParams.get("action"), "lookup_verified");
  assert.equal(url.searchParams.get("prescriptionId"), "rx-123");
  assert.equal(url.searchParams.get("patientName"), "Jane Doe");
  assert.equal(url.searchParams.has("blank"), false);
});

run("buildStatusErrorHref includes action detail and extra params", () => {
  const href = buildStatusErrorHref("reopened_recent", "Session expired", {
    prescriptionId: "rx-999"
  });

  const url = new URL(href, "http://localhost");

  assert.equal(url.pathname, "/status");
  assert.equal(url.searchParams.get("errorAction"), "reopened_recent");
  assert.equal(url.searchParams.get("error"), "Session expired");
  assert.equal(url.searchParams.get("prescriptionId"), "rx-999");
});

run("formatStatusSuccessMessage returns action-specific copy", () => {
  assert.equal(
    formatStatusSuccessMessage("reopened_recent", "rx-123"),
    "Prescription rx-123 was reopened from your recent history."
  );
  assert.equal(
    formatStatusSuccessMessage("preferences_updated", "rx-456"),
    "Notification preferences were updated for prescription rx-456."
  );
  assert.equal(
    formatStatusSuccessMessage("responded", "rx-789", "shipment_confirmation"),
    "Your delivery confirmation was sent to the pharmacy team for prescription rx-789."
  );
  assert.equal(
    formatStatusSuccessMessage("responded", "rx-790", "payment_follow_up"),
    "Your payment update was sent to the pharmacy team for prescription rx-790."
  );
});

run("formatStatusErrorMessage returns friendly fallback copy", () => {
  assert.equal(
    formatStatusErrorMessage("lookup_verified", "rx-123", undefined),
    "We could not verify that prescription. Re-enter the prescription ID and date of birth."
  );
  assert.equal(
    formatStatusErrorMessage("responded", "rx-123", "Please enter a longer message."),
    "Please enter a longer message."
  );
  assert.equal(
    formatStatusErrorMessage("responded", "rx-123", undefined, "shipment_confirmation"),
    "Your delivery confirmation could not be sent right now."
  );
});

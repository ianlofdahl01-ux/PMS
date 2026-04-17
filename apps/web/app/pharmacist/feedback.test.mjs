import assert from "node:assert/strict";
import {
  buildPharmacistErrorHref,
  buildPharmacistSuccessHref,
  formatPharmacistErrorMessage,
  formatPharmacistSuccessMessage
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

run("buildPharmacistSuccessHref includes action, updated flag, and trimmed extra params", () => {
  const href = buildPharmacistSuccessHref("rx-123", "assigned_to_me", {
    ownerView: "mine",
    blankValue: "   ",
    statusLabel: "under_review"
  });

  const url = new URL(href, "http://localhost");

  assert.equal(url.pathname, "/pharmacist");
  assert.equal(url.searchParams.get("updated"), "1");
  assert.equal(url.searchParams.get("prescriptionId"), "rx-123");
  assert.equal(url.searchParams.get("action"), "assigned_to_me");
  assert.equal(url.searchParams.get("ownerView"), "mine");
  assert.equal(url.searchParams.get("statusLabel"), "under_review");
  assert.equal(url.searchParams.has("blankValue"), false);
});

run("buildPharmacistErrorHref includes error action and preserves prescription focus context", () => {
  const href = buildPharmacistErrorHref("shipment_resolved", "Carrier API unavailable", {
    prescriptionId: "rx-999",
    historyTarget: "rx-999"
  });

  const url = new URL(href, "http://localhost");

  assert.equal(url.pathname, "/pharmacist");
  assert.equal(url.searchParams.get("errorAction"), "shipment_resolved");
  assert.equal(url.searchParams.get("error"), "Carrier API unavailable");
  assert.equal(url.searchParams.get("prescriptionId"), "rx-999");
  assert.equal(url.searchParams.get("historyTarget"), "rx-999");
});

run("formatPharmacistSuccessMessage returns action-specific copy", () => {
  assert.equal(
    formatPharmacistSuccessMessage("insurance_resolved", "rx-321"),
    "Prescription rx-321 insurance workflow was resolved."
  );
  assert.equal(
    formatPharmacistSuccessMessage("status_updated", "rx-321", "ready_for_fulfillment"),
    "Prescription rx-321 status was updated to ready for fulfillment."
  );
});

run("formatPharmacistErrorMessage returns friendly action-specific failure copy", () => {
  assert.equal(
    formatPharmacistErrorMessage("assigned_to_me", "rx-111", "Already assigned to another pharmacist"),
    "Prescription rx-111 could not be assigned to you. Already assigned to another pharmacist"
  );
  assert.equal(
    formatPharmacistErrorMessage("claimed_next", undefined, "No unassigned prescriptions are available right now."),
    "The next unassigned prescription could not be claimed. No unassigned prescriptions are available right now."
  );
});

run("formatPharmacistErrorMessage falls back to detail-only copy for unknown actions", () => {
  assert.equal(
    formatPharmacistErrorMessage("unknown_action", "rx-007", "Custom failure detail"),
    "Custom failure detail"
  );
  assert.equal(
    formatPharmacistErrorMessage(undefined, undefined, undefined),
    "Something went wrong while updating the pharmacist queue."
  );
});

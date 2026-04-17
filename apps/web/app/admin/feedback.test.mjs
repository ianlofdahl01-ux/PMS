import assert from "node:assert/strict";
import {
  buildAdminErrorHref,
  buildAdminSuccessHref,
  buildAdminSettingsHref,
  formatAdminErrorMessage,
  formatAdminSuccessMessage,
  formatAdminSettingsMessage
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

run("buildAdminSettingsHref includes settings key and trimmed extra params", () => {
  const href = buildAdminSettingsHref("workflow_family_reset", {
    family: "patient_response",
    blankValue: "   "
  });

  const url = new URL(href, "http://localhost");

  assert.equal(url.pathname, "/admin");
  assert.equal(url.searchParams.get("settings"), "workflow_family_reset");
  assert.equal(url.searchParams.get("family"), "patient_response");
  assert.equal(url.searchParams.has("blankValue"), false);
});

run("buildAdminSuccessHref includes updated action and trimmed context", () => {
  const href = buildAdminSuccessHref("invite_user", {
    username: "ops.admin@example.com",
    blankValue: "   "
  });

  const url = new URL(href, "http://localhost");

  assert.equal(url.pathname, "/admin");
  assert.equal(url.searchParams.get("updated"), "1");
  assert.equal(url.searchParams.get("action"), "invite_user");
  assert.equal(url.searchParams.get("username"), "ops.admin@example.com");
  assert.equal(url.searchParams.has("blankValue"), false);
});

run("buildAdminErrorHref includes action, error, and trimmed context", () => {
  const href = buildAdminErrorHref("workflow_updated", "Background job is already running", {
    prescriptionId: "rx-900",
    blankValue: ""
  });

  const url = new URL(href, "http://localhost");

  assert.equal(url.pathname, "/admin");
  assert.equal(url.searchParams.get("errorAction"), "workflow_updated");
  assert.equal(url.searchParams.get("error"), "Background job is already running");
  assert.equal(url.searchParams.get("prescriptionId"), "rx-900");
  assert.equal(url.searchParams.has("blankValue"), false);
});

run("formatAdminSettingsMessage returns action-specific copy", () => {
  assert.equal(
    formatAdminSettingsMessage("thresholds_saved"),
    "Operational alert thresholds were saved."
  );
  assert.equal(
    formatAdminSettingsMessage("workflow_family_reset", "patient_response"),
    "The patient response family policy was reset to default."
  );
});

run("formatAdminSuccessMessage returns action-specific copy", () => {
  assert.equal(
    formatAdminSuccessMessage("invite_user", "jane.pharmacist"),
    "Invite created for jane.pharmacist. Refreshes should now show its notification progress here."
  );
  assert.equal(
    formatAdminSuccessMessage("insurance_resolved", undefined, undefined, "rx_900"),
    "Insurance workflow updated for rx_900. The latest coverage outcome is shown below."
  );
  assert.equal(
    formatAdminSuccessMessage("shipment_resolved", undefined, undefined, "rx_901"),
    "Shipment workflow updated for rx_901. The latest delivery outcome is shown below."
  );
  assert.equal(
    formatAdminSuccessMessage("workflow_family_reset", undefined, "patient_response"),
    "The patient response family policy was reset to default."
  );
});

run("formatAdminErrorMessage returns friendly action-specific failure copy", () => {
  assert.equal(
    formatAdminErrorMessage("shipment_resolved", "Carrier API unavailable"),
    "The shipment workflow could not be resolved. Carrier API unavailable"
  );
  assert.equal(
    formatAdminErrorMessage("workflow_family_reset", "Confirm the family reset before continuing"),
    "The selected family workflow policy could not be reset. Confirm the family reset before continuing"
  );
});

run("formatAdminErrorMessage falls back cleanly for unknown actions", () => {
  assert.equal(
    formatAdminErrorMessage("unknown_action", "Custom failure detail"),
    "Custom failure detail"
  );
  assert.equal(
    formatAdminErrorMessage(undefined, undefined),
    "Something went wrong while updating the admin console."
  );
  assert.equal(
    formatAdminSuccessMessage("unknown_action", undefined, undefined),
    null
  );
});

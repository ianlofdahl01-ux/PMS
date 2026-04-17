import type {
  OperationalAnalyticsThresholdView,
  OperationalSettingsView,
  OperationalSettingsRecord,
  UpdateOperationalAnalyticsThresholdsInput
} from "../../../packages/shared-contracts/src";
import { readOperationalSettings, writeOperationalSettings } from "./repository";

export async function getOperationalSettings(): Promise<OperationalSettingsRecord> {
  return readOperationalSettings();
}

export async function updateOperationalAnalyticsThresholds(
  actorId: string,
  input: UpdateOperationalAnalyticsThresholdsInput
): Promise<OperationalSettingsRecord> {
  const current = await readOperationalSettings();
  const updated: OperationalSettingsRecord = {
    ...current,
    analyticsAlertThresholds: {
      blockedBacklogCount: input.blockedBacklogCount,
      shipmentHealthMinimumOpenCount: input.shipmentHealthMinimumOpenCount,
      shipmentHealthSignals: input.shipmentHealthSignals,
      ownerOverloadActiveCount: input.ownerOverloadActiveCount,
      ownerOverloadBlockedCount: input.ownerOverloadBlockedCount,
      ownerOverloadOverdueCount: input.ownerOverloadOverdueCount,
      ownerOverloadPatientReplyCount: input.ownerOverloadPatientReplyCount
    },
    updatedAt: new Date().toISOString(),
    updatedBy: actorId
  };

  await writeOperationalSettings(updated);
  return updated;
}

export async function updateOperationalWorkflowPolicy(
  actorId: string,
  input: OperationalSettingsRecord["workflowPolicy"]
): Promise<OperationalSettingsRecord> {
  const current = await readOperationalSettings();
  const updated: OperationalSettingsRecord = {
    ...current,
    workflowPolicy: input,
    updatedAt: new Date().toISOString(),
    updatedBy: actorId
  };

  await writeOperationalSettings(updated);
  return updated;
}

export async function getOperationalAnalyticsThresholdView(): Promise<OperationalAnalyticsThresholdView> {
  const settings = await readOperationalSettings();

  return {
    thresholds: settings.analyticsAlertThresholds,
    generatedAt: new Date().toISOString(),
    updatedAt: settings.updatedAt,
    updatedBy: settings.updatedBy
  };
}

export async function getOperationalSettingsView(): Promise<OperationalSettingsView> {
  const settings = await readOperationalSettings();

  return {
    analyticsAlertThresholds: settings.analyticsAlertThresholds,
    workflowPolicy: settings.workflowPolicy,
    generatedAt: new Date().toISOString(),
    updatedAt: settings.updatedAt,
    updatedBy: settings.updatedBy
  };
}

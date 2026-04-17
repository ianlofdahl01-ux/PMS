import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { appConfig, dataPaths } from "../../../packages/config/src";
import { ensurePostgresSchema, getPostgresPool, isPostgresEnabled } from "../../../packages/config/src/postgres";
import type { OperationalSettingsRecord } from "../../../packages/shared-contracts/src";

const operationalSettingsId = "default";
const operationalExceptionFamilies = [
  "insurance",
  "prescriber",
  "inventory",
  "scheduling",
  "shipment",
  "outreach",
  "patient_response"
] as const;

async function ensureFile(filePath: string, defaultValue: string) {
  await mkdir(path.dirname(filePath), { recursive: true });

  try {
    await readFile(filePath, "utf8");
  } catch {
    await writeFile(filePath, defaultValue, "utf8");
  }
}

function buildDefaultOperationalSettings(): OperationalSettingsRecord {
  const now = new Date().toISOString();

  return {
    analyticsAlertThresholds: appConfig.operationalAnalyticsAlertThresholds,
    workflowPolicy: appConfig.operationalWorkflowPolicy,
    updatedAt: now,
    updatedBy: "system"
  };
}

function normalizeOperationalSettings(
  value: Partial<OperationalSettingsRecord> | null | undefined
): OperationalSettingsRecord {
  const defaults = buildDefaultOperationalSettings();
  const familyPolicies = operationalExceptionFamilies.reduce<typeof defaults.workflowPolicy.familyPolicies>(
    (summary, family) => {
      summary[family] = {
        stageSlaHours: {
          ...defaults.workflowPolicy.familyPolicies[family].stageSlaHours,
          ...(value?.workflowPolicy?.familyPolicies?.[family]?.stageSlaHours ?? {})
        },
        escalationPolicy: {
          ...defaults.workflowPolicy.familyPolicies[family].escalationPolicy,
          ...(value?.workflowPolicy?.familyPolicies?.[family]?.escalationPolicy ?? {})
        },
        patientResponseAutomation: {
          ...defaults.workflowPolicy.familyPolicies[family].patientResponseAutomation,
          ...(value?.workflowPolicy?.familyPolicies?.[family]?.patientResponseAutomation ?? {})
        }
      };
      return summary;
    },
    {} as typeof defaults.workflowPolicy.familyPolicies
  );

  return {
    analyticsAlertThresholds: {
      ...defaults.analyticsAlertThresholds,
      ...(value?.analyticsAlertThresholds ?? {})
    },
    workflowPolicy: {
      stageSlaHours: {
        ...defaults.workflowPolicy.stageSlaHours,
        ...(value?.workflowPolicy?.stageSlaHours ?? {})
      },
      escalationPolicy: {
        ...defaults.workflowPolicy.escalationPolicy,
        ...(value?.workflowPolicy?.escalationPolicy ?? {})
      },
      patientResponseAutomation: {
        ...defaults.workflowPolicy.patientResponseAutomation,
        ...(value?.workflowPolicy?.patientResponseAutomation ?? {})
      },
      familyPolicies
    },
    updatedAt: value?.updatedAt ?? defaults.updatedAt,
    updatedBy: value?.updatedBy ?? defaults.updatedBy
  };
}

export async function readOperationalSettings(): Promise<OperationalSettingsRecord> {
  if (isPostgresEnabled()) {
    await ensurePostgresSchema();
    const pool = getPostgresPool();
    const existing = await pool.query(
      `SELECT analytics_alert_thresholds, updated_at, updated_by
              , workflow_policy
       FROM operational_settings
       WHERE id = $1`,
      [operationalSettingsId]
    );

    if (existing.rowCount === 0) {
      const defaults = buildDefaultOperationalSettings();
      await pool.query(
        `INSERT INTO operational_settings (id, analytics_alert_thresholds, updated_at, updated_by, created_at, workflow_policy)
         VALUES ($1, $2::jsonb, $3, $4, $5, $6::jsonb)`,
        [
          operationalSettingsId,
          JSON.stringify(defaults.analyticsAlertThresholds),
          defaults.updatedAt,
          defaults.updatedBy ?? null,
          defaults.updatedAt,
          JSON.stringify(defaults.workflowPolicy)
        ]
      );

      return defaults;
    }

    const row = existing.rows[0];
    return normalizeOperationalSettings({
      analyticsAlertThresholds: row.analytics_alert_thresholds,
      workflowPolicy: row.workflow_policy,
      updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
      updatedBy: row.updated_by ?? undefined
    });
  }

  const defaults = buildDefaultOperationalSettings();
  await ensureFile(dataPaths.operationalSettings, JSON.stringify(defaults, null, 2));
  const contents = await readFile(dataPaths.operationalSettings, "utf8");
  return normalizeOperationalSettings(JSON.parse(contents) as OperationalSettingsRecord);
}

export async function writeOperationalSettings(settings: OperationalSettingsRecord) {
  if (isPostgresEnabled()) {
    await ensurePostgresSchema();
    await getPostgresPool().query(
      `INSERT INTO operational_settings (id, analytics_alert_thresholds, updated_at, updated_by, created_at, workflow_policy)
       VALUES ($1, $2::jsonb, $3, $4, $5, $6::jsonb)
       ON CONFLICT (id)
       DO UPDATE SET analytics_alert_thresholds = EXCLUDED.analytics_alert_thresholds,
                     workflow_policy = EXCLUDED.workflow_policy,
                     updated_at = EXCLUDED.updated_at,
                     updated_by = EXCLUDED.updated_by`,
      [
        operationalSettingsId,
        JSON.stringify(settings.analyticsAlertThresholds),
        settings.updatedAt,
        settings.updatedBy ?? null,
        settings.updatedAt,
        JSON.stringify(settings.workflowPolicy)
      ]
    );
    return settings;
  }

  await ensureFile(dataPaths.operationalSettings, JSON.stringify(settings, null, 2));
  await writeFile(dataPaths.operationalSettings, JSON.stringify(settings, null, 2), "utf8");
  return settings;
}

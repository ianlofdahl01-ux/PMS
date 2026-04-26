import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type {
  OperationalExceptionFamily,
  OperationalExceptionFamilyPolicy,
  OperationalAnalyticsAlertThresholds,
  OperationalWorkflowPolicy
} from "../../shared-contracts/src";

function resolveEnvPath() {
  const candidates = [
    path.resolve(process.cwd(), ".env"),
    path.resolve(process.cwd(), "..", "..", ".env")
  ];

  return candidates.find((candidate) => existsSync(candidate));
}

function applyEnvFile() {
  const envPath = resolveEnvPath();

  if (!envPath) {
    return;
  }

  const contents = readFileSync(envPath, "utf8");

  for (const line of contents.split(/\r?\n/)) {
    const trimmed = line.trim();

    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }

    const separatorIndex = trimmed.indexOf("=");

    if (separatorIndex === -1) {
      continue;
    }

    const key = trimmed.slice(0, separatorIndex).trim();
    const rawValue = trimmed.slice(separatorIndex + 1).trim();
    const value =
      (rawValue.startsWith("\"") && rawValue.endsWith("\"")) ||
      (rawValue.startsWith("'") && rawValue.endsWith("'"))
        ? rawValue.slice(1, -1)
        : rawValue;

    if (!(key in process.env)) {
      process.env[key] = value;
    }
  }
}

applyEnvFile();

export function getRequiredEnv(name: string): string {
  const value = process.env[name];

  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  return value;
}

function getNumberEnv(name: string, fallback: number) {
  const value = process.env[name];

  if (!value?.trim()) {
    return fallback;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function getShipmentHealthSignalsEnv(): OperationalAnalyticsAlertThresholds["shipmentHealthSignals"] {
  const rawValue = process.env.OPERATIONS_ALERT_SHIPMENT_HEALTH_SIGNALS;

  if (!rawValue?.trim()) {
    return ["watch", "worsening"];
  }

  const signals = rawValue
    .split(",")
    .map((value) => value.trim())
    .filter((value): value is OperationalAnalyticsAlertThresholds["shipmentHealthSignals"][number] =>
      value === "watch" || value === "worsening"
    );

  return signals.length > 0 ? signals : ["watch", "worsening"];
}

function getOperationalFamilyEnvPrefix(family: OperationalExceptionFamily) {
  return `OPERATIONS_FAMILY_${family.toUpperCase()}`;
}

const operationalAnalyticsAlertThresholds: OperationalAnalyticsAlertThresholds = {
  blockedBacklogCount: getNumberEnv("OPERATIONS_ALERT_BLOCKED_BACKLOG_COUNT", 1),
  shipmentHealthMinimumOpenCount: getNumberEnv("OPERATIONS_ALERT_SHIPMENT_HEALTH_MIN_OPEN_COUNT", 1),
  shipmentHealthSignals: getShipmentHealthSignalsEnv(),
  ownerOverloadActiveCount: getNumberEnv("OPERATIONS_ALERT_OWNER_OVERLOAD_ACTIVE_COUNT", 4),
  ownerOverloadBlockedCount: getNumberEnv("OPERATIONS_ALERT_OWNER_OVERLOAD_BLOCKED_COUNT", 2),
  ownerOverloadOverdueCount: getNumberEnv("OPERATIONS_ALERT_OWNER_OVERLOAD_OVERDUE_COUNT", 2),
  ownerOverloadPatientReplyCount: getNumberEnv("OPERATIONS_ALERT_OWNER_OVERLOAD_PATIENT_REPLY_COUNT", 2)
};

const operationalExceptionFamilies: OperationalExceptionFamily[] = [
  "insurance",
  "prescriber",
  "inventory",
  "scheduling",
  "shipment",
  "outreach",
  "patient_response"
];

function cloneFamilyPolicy(basePolicy: Omit<OperationalWorkflowPolicy, "familyPolicies">): OperationalExceptionFamilyPolicy {
  return {
    stageSlaHours: {
      ...basePolicy.stageSlaHours
    },
    escalationPolicy: {
      ...basePolicy.escalationPolicy
    },
    patientResponseAutomation: {
      ...basePolicy.patientResponseAutomation
    }
  };
}

function buildOperationalWorkflowPolicy(): OperationalWorkflowPolicy {
  const basePolicy = {
    stageSlaHours: {
      received: getNumberEnv("OPERATIONS_SLA_RECEIVED_HOURS", 2),
      underReview: getNumberEnv("OPERATIONS_SLA_UNDER_REVIEW_HOURS", 4),
      paymentPending: getNumberEnv("OPERATIONS_SLA_PAYMENT_PENDING_HOURS", 6),
      readyForFulfillment: getNumberEnv("OPERATIONS_SLA_READY_FOR_FULFILLMENT_HOURS", 3)
    },
    escalationPolicy: {
      staleBlockedHours: getNumberEnv("OPERATIONS_ESCALATION_STALE_BLOCKED_HOURS", 2),
      stalePausedHours: getNumberEnv("OPERATIONS_ESCALATION_STALE_PAUSED_HOURS", 4)
    },
    patientResponseAutomation: {
      reminderIntervalHours: getNumberEnv("OPERATIONS_PATIENT_RESPONSE_REMINDER_INTERVAL_HOURS", 24),
      escalationHours: getNumberEnv("OPERATIONS_PATIENT_RESPONSE_ESCALATION_HOURS", 48),
      maxReminders: getNumberEnv("OPERATIONS_PATIENT_RESPONSE_MAX_REMINDERS", 2)
    }
  } satisfies Omit<OperationalWorkflowPolicy, "familyPolicies">;

  return {
    ...basePolicy,
    familyPolicies: operationalExceptionFamilies.reduce<OperationalWorkflowPolicy["familyPolicies"]>(
      (summary, family) => {
        const familyPrefix = getOperationalFamilyEnvPrefix(family);
        summary[family] = {
          stageSlaHours: {
            received: getNumberEnv(`${familyPrefix}_SLA_RECEIVED_HOURS`, basePolicy.stageSlaHours.received),
            underReview: getNumberEnv(`${familyPrefix}_SLA_UNDER_REVIEW_HOURS`, basePolicy.stageSlaHours.underReview),
            paymentPending: getNumberEnv(
              `${familyPrefix}_SLA_PAYMENT_PENDING_HOURS`,
              basePolicy.stageSlaHours.paymentPending
            ),
            readyForFulfillment: getNumberEnv(
              `${familyPrefix}_SLA_READY_FOR_FULFILLMENT_HOURS`,
              basePolicy.stageSlaHours.readyForFulfillment
            )
          },
          escalationPolicy: {
            staleBlockedHours: getNumberEnv(
              `${familyPrefix}_ESCALATION_STALE_BLOCKED_HOURS`,
              basePolicy.escalationPolicy.staleBlockedHours
            ),
            stalePausedHours: getNumberEnv(
              `${familyPrefix}_ESCALATION_STALE_PAUSED_HOURS`,
              basePolicy.escalationPolicy.stalePausedHours
            )
          },
          patientResponseAutomation: {
            reminderIntervalHours: getNumberEnv(
              `${familyPrefix}_PATIENT_RESPONSE_REMINDER_INTERVAL_HOURS`,
              basePolicy.patientResponseAutomation.reminderIntervalHours
            ),
            escalationHours: getNumberEnv(
              `${familyPrefix}_PATIENT_RESPONSE_ESCALATION_HOURS`,
              basePolicy.patientResponseAutomation.escalationHours
            ),
            maxReminders: getNumberEnv(
              `${familyPrefix}_PATIENT_RESPONSE_MAX_REMINDERS`,
              basePolicy.patientResponseAutomation.maxReminders
            )
          }
        };
        return summary;
      },
      {} as OperationalWorkflowPolicy["familyPolicies"]
    )
  };
}

const operationalWorkflowPolicy: OperationalWorkflowPolicy = buildOperationalWorkflowPolicy();

export const appConfig = {
  persistenceMode: process.env.PERSISTENCE_MODE ?? "file",
  postgresUrl: process.env.POSTGRES_URL ?? "",
  redisUrl: process.env.REDIS_URL ?? "",
  rabbitmqUrl: process.env.RABBITMQ_URL ?? "",
  s3Endpoint: process.env.S3_ENDPOINT ?? "",
  apiPort: Number(process.env.API_PORT ?? "4000"),
  apiBaseUrl: process.env.API_BASE_URL ?? "http://localhost:4000",
  pharmacistUsername: process.env.PHARMACIST_USERNAME ?? "pharmacist",
  pharmacistPassword: process.env.PHARMACIST_PASSWORD ?? "changeme",
  pharmacistSessionSecret: process.env.PHARMACIST_SESSION_SECRET ?? "development-secret",
  pharmacistDisplayName: process.env.PHARMACIST_DISPLAY_NAME ?? "Default Pharmacist",
  providerStatusSecret:
    process.env.PROVIDER_STATUS_SECRET ??
    process.env.PHARMACIST_SESSION_SECRET ??
    "development-secret",
  providerStatusLinkTtlHours: Number(process.env.PROVIDER_STATUS_LINK_TTL_HOURS ?? "168"),
  notificationWebhookSecret: process.env.NOTIFICATION_WEBHOOK_SECRET ?? "",
  notificationMaxAttempts: Number(process.env.NOTIFICATION_MAX_ATTEMPTS ?? "3"),
  notificationRetryDelayMs: Number(process.env.NOTIFICATION_RETRY_DELAY_MS ?? "300000"),
  emailProviderMode: process.env.EMAIL_PROVIDER_MODE ?? "console",
  emailProviderUrl: process.env.EMAIL_PROVIDER_URL ?? "",
  emailProviderToken: process.env.EMAIL_PROVIDER_TOKEN ?? "",
  emailProviderFrom: process.env.EMAIL_PROVIDER_FROM ?? "no-reply@pharmacy.local",
  smsProviderMode: process.env.SMS_PROVIDER_MODE ?? "console",
  smsProviderUrl: process.env.SMS_PROVIDER_URL ?? "",
  smsProviderToken: process.env.SMS_PROVIDER_TOKEN ?? "",
  smsProviderFrom: process.env.SMS_PROVIDER_FROM ?? "Pharmacy",
  webBaseUrl: process.env.WEB_BASE_URL ?? "http://localhost:3000",
  invitationTtlHours: Number(process.env.INVITATION_TTL_HOURS ?? "72"),
  passwordResetTtlHours: Number(process.env.PASSWORD_RESET_TTL_HOURS ?? "2"),
  operationalAnalyticsAlertThresholds,
  operationalWorkflowPolicy
};

function resolveDataDirectory() {
  const directPath = path.resolve(process.cwd(), "data");

  if (existsSync(directPath)) {
    return directPath;
  }

  return path.resolve(process.cwd(), "..", "..", "data");
}

const dataDirectory = resolveDataDirectory();

export const dataPaths = {
  patients: path.join(dataDirectory, "patients.json"),
  prescriptions: path.join(dataDirectory, "prescriptions.json"),
  auditLogs: path.join(dataDirectory, "audit-logs.json"),
  users: path.join(dataDirectory, "users.json"),
  events: path.join(dataDirectory, "events.json"),
  notifications: path.join(dataDirectory, "notifications.json"),
  operationalSettings: path.join(dataDirectory, "operational-settings.json")
};

import type {
  CreateIntakeSubmissionInput,
  CreatePrescriberIntakeSubmissionInput,
  OperationalExceptionFamily,
  InsuranceIssueSubtype,
  InsuranceResolution,
  InventoryIssueSubtype,
  InventoryResolution,
  OutreachChannel,
  OutreachResolution,
  PayerOutreachChannel,
  PrescriberIssueSubtype,
  PrescriberOutreachChannel,
  PrescriberResolution,
  CarrierOutreachChannel,
  ShipmentIssueSubtype,
  ShipmentProgress,
  ShipmentResolution,
  SchedulingFulfillmentIssueSubtype,
  SchedulingFulfillmentResolution,
  SchedulingOutreachChannel,
  PrescriptionStatus,
  PrescriptionWorkflowReason,
  PrescriptionWorkflowState,
  UpdateOperationalWorkflowPolicyInput,
  UpdateOperationalAnalyticsThresholdsInput,
  UpdatePatientNotificationPreferencesInput,
  LookupPatientPrescriptionInput,
  RequestRefillInput,
  UpdatePrescriptionWorkflowInput,
  UpdatePrescriptionStatusInput
} from "../../../packages/shared-contracts/src";

type ValidationResult<T> =
  | { success: true; data: T }
  | { success: false; errors: string[] };

const validStatuses: PrescriptionStatus[] = [
  "received",
  "under_review",
  "payment_pending",
  "ready_for_fulfillment",
  "shipped"
];

const validWorkflowStates: PrescriptionWorkflowState[] = ["pending", "in_progress", "paused", "blocked"];
const validWorkflowReasons: PrescriptionWorkflowReason[] = [
  "clinical_review",
  "insurance_issue",
  "inventory_shortage",
  "fulfillment_delay",
  "shipment_exception",
  "provider_question",
  "patient_response",
  "payment_outreach",
  "other"
];
const validInsuranceIssueSubtypes: InsuranceIssueSubtype[] = [
  "prior_authorization",
  "coverage_denied",
  "formulary_exception",
  "step_therapy",
  "plan_limit",
  "coordination_of_benefits",
  "member_info_mismatch",
  "other"
];
const validPayerOutreachChannels: PayerOutreachChannel[] = ["phone", "fax", "portal", "email", "other"];
const validInsuranceResolutions: InsuranceResolution[] = [
  "approved_by_payer",
  "authorization_approved",
  "alternate_benefit_found",
  "coverage_denied",
  "patient_action_required"
];
const validPrescriberIssueSubtypes: PrescriberIssueSubtype[] = [
  "clarification_needed",
  "therapy_change_request",
  "missing_signature",
  "dosage_verification",
  "refill_approval",
  "substitution_approval",
  "patient_safety_question",
  "other"
];
const validPrescriberOutreachChannels: PrescriberOutreachChannel[] = ["phone", "fax", "ehr", "email", "other"];
const validPrescriberResolutions: PrescriberResolution[] = [
  "clarification_received",
  "change_approved",
  "refill_approved",
  "prescriber_denied",
  "patient_action_required"
];
const validInventoryIssueSubtypes: InventoryIssueSubtype[] = [
  "manufacturer_backorder",
  "local_out_of_stock",
  "cold_chain_delay",
  "partial_fill_only",
  "ndc_substitution_review",
  "supplier_delay",
  "damaged_inventory",
  "other"
];
const validSupplierOutreachChannels = ["phone", "portal", "email", "wholesaler_api", "other"] as const;
const validInventoryResolutions: InventoryResolution[] = [
  "stock_confirmed",
  "restock_eta_confirmed",
  "partial_fill_available",
  "substitution_available",
  "inventory_unavailable",
  "patient_action_required"
];
const validSchedulingFulfillmentIssueSubtypes: SchedulingFulfillmentIssueSubtype[] = [
  "delivery_window_coordination",
  "pickup_appointment_needed",
  "address_confirmation",
  "signature_requirement",
  "courier_capacity_delay",
  "weather_disruption",
  "missed_handoff",
  "other"
];
const validSchedulingOutreachChannels: SchedulingOutreachChannel[] = ["courier", "phone", "sms", "email", "portal", "other"];
const validSchedulingFulfillmentResolutions: SchedulingFulfillmentResolution[] = [
  "delivery_scheduled",
  "pickup_scheduled",
  "address_confirmed",
  "rescheduled_after_miss",
  "unable_to_schedule",
  "patient_action_required"
];
const validShipmentIssueSubtypes: ShipmentIssueSubtype[] = [
  "carrier_scan_missing",
  "delivery_failed",
  "damaged_in_transit",
  "temperature_excursion",
  "returned_to_sender",
  "signature_failed",
  "other"
];
const validCarrierOutreachChannels: CarrierOutreachChannel[] = ["carrier_portal", "phone", "email", "patient", "other"];
const validShipmentResolutions: ShipmentResolution[] = [
  "tracking_restored",
  "redelivery_scheduled",
  "pickup_converted",
  "replacement_required",
  "returned_to_sender_confirmed",
  "patient_action_required"
];
const validShipmentProgresses: ShipmentProgress[] = [
  "label_created",
  "in_transit",
  "out_for_delivery",
  "delivered"
];
const validOutreachChannels: OutreachChannel[] = ["phone", "sms", "email", "portal", "other"];
const validOutreachResolutions: OutreachResolution[] = [
  "resolved_after_reply",
  "closed_alternate_channel",
  "unable_to_reach"
];
const validPrescriptionOriginatorRoles = ["patient", "prescriber", "pharmacy"] as const;
const validPrescriptionSourceChannels = [
  "patient_portal",
  "provider_portal",
  "ehr",
  "fax",
  "phone",
  "api",
  "paper",
  "other"
] as const;
const validOperationalAlertHealthSignals = ["watch", "worsening"] as const;
const operationalExceptionFamilies: OperationalExceptionFamily[] = [
  "insurance",
  "prescriber",
  "inventory",
  "scheduling",
  "shipment",
  "outreach",
  "patient_response"
];

export function parsePrescriptionStatus(value: string | null | undefined): PrescriptionStatus | undefined {
  if (!value) {
    return undefined;
  }

  const normalized = value.trim() as PrescriptionStatus;
  return validStatuses.includes(normalized) ? normalized : undefined;
}

export function parsePrescriptionWorkflowState(value: string | null | undefined): PrescriptionWorkflowState | undefined {
  if (!value) {
    return undefined;
  }

  const normalized = value.trim() as PrescriptionWorkflowState;
  return validWorkflowStates.includes(normalized) ? normalized : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function readString(record: Record<string, unknown>, key: string) {
  const value = record[key];
  return typeof value === "string" ? value.trim() : "";
}

function readNumber(record: Record<string, unknown>, key: string) {
  const value = record[key];

  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }

  return undefined;
}

function readStringArray(record: Record<string, unknown>, key: string) {
  const value = record[key];

  if (Array.isArray(value)) {
    return value.filter((entry): entry is string => typeof entry === "string").map((entry) => entry.trim()).filter(Boolean);
  }

  if (typeof value === "string" && value.trim()) {
    return value
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean);
  }

  return [];
}

function readNestedRecord(record: Record<string, unknown>, key: string) {
  const value = record[key];
  return isRecord(value) ? value : undefined;
}

function readBoolean(record: Record<string, unknown>, key: string) {
  const value = record[key];

  if (typeof value === "boolean") {
    return value;
  }

  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();

    if (normalized === "true") {
      return true;
    }

    if (normalized === "false") {
      return false;
    }
  }

  return undefined;
}

function readPositiveIntegerValue(value: unknown) {
  if (typeof value === "number" && Number.isInteger(value) && value >= 1) {
    return value;
  }

  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    return Number.isInteger(parsed) && parsed >= 1 ? parsed : undefined;
  }

  return undefined;
}

function readPositiveIntegerFromRecord(record: Record<string, unknown>, key: string) {
  return readPositiveIntegerValue(record[key]);
}

export function validateOperationalAnalyticsThresholds(
  value: unknown
): ValidationResult<UpdateOperationalAnalyticsThresholdsInput> {
  if (!isRecord(value)) {
    return { success: false, errors: ["Request body must be a JSON object."] };
  }

  const blockedBacklogCount = readNumber(value, "blockedBacklogCount");
  const shipmentHealthMinimumOpenCount = readNumber(value, "shipmentHealthMinimumOpenCount");
  const ownerOverloadActiveCount = readNumber(value, "ownerOverloadActiveCount");
  const ownerOverloadBlockedCount = readNumber(value, "ownerOverloadBlockedCount");
  const ownerOverloadOverdueCount = readNumber(value, "ownerOverloadOverdueCount");
  const ownerOverloadPatientReplyCount = readNumber(value, "ownerOverloadPatientReplyCount");
  const shipmentHealthSignals = readStringArray(value, "shipmentHealthSignals");
  const errors: string[] = [];

  const numericFields = [
    ["blockedBacklogCount", blockedBacklogCount],
    ["shipmentHealthMinimumOpenCount", shipmentHealthMinimumOpenCount],
    ["ownerOverloadActiveCount", ownerOverloadActiveCount],
    ["ownerOverloadBlockedCount", ownerOverloadBlockedCount],
    ["ownerOverloadOverdueCount", ownerOverloadOverdueCount],
    ["ownerOverloadPatientReplyCount", ownerOverloadPatientReplyCount]
  ] as const;

  for (const [field, fieldValue] of numericFields) {
    if (fieldValue === undefined || !Number.isInteger(fieldValue) || fieldValue < 1) {
      errors.push(`${field} must be an integer greater than or equal to 1.`);
    }
  }

  if (shipmentHealthSignals.length === 0) {
    errors.push("shipmentHealthSignals must include at least one health signal.");
  }

  if (
    shipmentHealthSignals.some(
      (signal) => !validOperationalAlertHealthSignals.includes(signal as (typeof validOperationalAlertHealthSignals)[number])
    )
  ) {
    errors.push("shipmentHealthSignals can only include watch or worsening.");
  }

  if (errors.length > 0) {
    return { success: false, errors };
  }

  return {
    success: true,
    data: {
      blockedBacklogCount: blockedBacklogCount as number,
      shipmentHealthMinimumOpenCount: shipmentHealthMinimumOpenCount as number,
      shipmentHealthSignals: Array.from(new Set(shipmentHealthSignals)) as UpdateOperationalAnalyticsThresholdsInput["shipmentHealthSignals"],
      ownerOverloadActiveCount: ownerOverloadActiveCount as number,
      ownerOverloadBlockedCount: ownerOverloadBlockedCount as number,
      ownerOverloadOverdueCount: ownerOverloadOverdueCount as number,
      ownerOverloadPatientReplyCount: ownerOverloadPatientReplyCount as number
    }
  };
}

export function validateOperationalWorkflowPolicy(
  value: unknown
): ValidationResult<UpdateOperationalWorkflowPolicyInput> {
  if (!isRecord(value)) {
    return { success: false, errors: ["Request body must be a JSON object."] };
  }

  const nestedStageSlaHours = readNestedRecord(value, "stageSlaHours");
  const nestedEscalationPolicy = readNestedRecord(value, "escalationPolicy");
  const nestedPatientResponseAutomation = readNestedRecord(value, "patientResponseAutomation");

  const received =
    readPositiveIntegerFromRecord(nestedStageSlaHours ?? {}, "received") ??
    readPositiveIntegerFromRecord(value, "receivedSlaHours");
  const underReview =
    readPositiveIntegerFromRecord(nestedStageSlaHours ?? {}, "underReview") ??
    readPositiveIntegerFromRecord(value, "underReviewSlaHours");
  const paymentPending =
    readPositiveIntegerFromRecord(nestedStageSlaHours ?? {}, "paymentPending") ??
    readPositiveIntegerFromRecord(value, "paymentPendingSlaHours");
  const readyForFulfillment =
    readPositiveIntegerFromRecord(nestedStageSlaHours ?? {}, "readyForFulfillment") ??
    readPositiveIntegerFromRecord(value, "readyForFulfillmentSlaHours");
  const staleBlockedHours =
    readPositiveIntegerFromRecord(nestedEscalationPolicy ?? {}, "staleBlockedHours") ??
    readPositiveIntegerFromRecord(value, "staleBlockedHours");
  const stalePausedHours =
    readPositiveIntegerFromRecord(nestedEscalationPolicy ?? {}, "stalePausedHours") ??
    readPositiveIntegerFromRecord(value, "stalePausedHours");
  const reminderIntervalHours =
    readPositiveIntegerFromRecord(nestedPatientResponseAutomation ?? {}, "reminderIntervalHours") ??
    readPositiveIntegerFromRecord(value, "patientResponseReminderIntervalHours");
  const escalationHours =
    readPositiveIntegerFromRecord(nestedPatientResponseAutomation ?? {}, "escalationHours") ??
    readPositiveIntegerFromRecord(value, "patientResponseEscalationHours");
  const maxReminders =
    readPositiveIntegerFromRecord(nestedPatientResponseAutomation ?? {}, "maxReminders") ??
    readPositiveIntegerFromRecord(value, "patientResponseMaxReminders");
  const errors: string[] = [];

  const numericFields = [
    ["receivedSlaHours", received],
    ["underReviewSlaHours", underReview],
    ["paymentPendingSlaHours", paymentPending],
    ["readyForFulfillmentSlaHours", readyForFulfillment],
    ["staleBlockedHours", staleBlockedHours],
    ["stalePausedHours", stalePausedHours],
    ["patientResponseReminderIntervalHours", reminderIntervalHours],
    ["patientResponseEscalationHours", escalationHours],
    ["patientResponseMaxReminders", maxReminders]
  ] as const;

  for (const [field, fieldValue] of numericFields) {
    if (fieldValue === undefined) {
      errors.push(`${field} must be an integer greater than or equal to 1.`);
    }
  }

  if (
    reminderIntervalHours !== undefined &&
    escalationHours !== undefined &&
    reminderIntervalHours > escalationHours
  ) {
    errors.push("patientResponseReminderIntervalHours cannot be greater than patientResponseEscalationHours.");
  }

  const nestedFamilyPolicies = readNestedRecord(value, "familyPolicies");
  const validatedFamilyPolicies = operationalExceptionFamilies.reduce<
    UpdateOperationalWorkflowPolicyInput["familyPolicies"]
  >((summary, family) => {
    const familyRecord = nestedFamilyPolicies ? readNestedRecord(nestedFamilyPolicies, family) : undefined;
    const familyStageSlaHours = familyRecord ? readNestedRecord(familyRecord, "stageSlaHours") : undefined;
    const familyEscalationPolicy = familyRecord ? readNestedRecord(familyRecord, "escalationPolicy") : undefined;
    const familyPatientResponseAutomation = familyRecord
      ? readNestedRecord(familyRecord, "patientResponseAutomation")
      : undefined;

    const familyReceived =
      readPositiveIntegerFromRecord(familyStageSlaHours ?? {}, "received") ?? received;
    const familyUnderReview =
      readPositiveIntegerFromRecord(familyStageSlaHours ?? {}, "underReview") ?? underReview;
    const familyPaymentPending =
      readPositiveIntegerFromRecord(familyStageSlaHours ?? {}, "paymentPending") ?? paymentPending;
    const familyReadyForFulfillment =
      readPositiveIntegerFromRecord(familyStageSlaHours ?? {}, "readyForFulfillment") ?? readyForFulfillment;
    const familyStaleBlockedHours =
      readPositiveIntegerFromRecord(familyEscalationPolicy ?? {}, "staleBlockedHours") ?? staleBlockedHours;
    const familyStalePausedHours =
      readPositiveIntegerFromRecord(familyEscalationPolicy ?? {}, "stalePausedHours") ?? stalePausedHours;
    const familyReminderIntervalHours =
      readPositiveIntegerFromRecord(familyPatientResponseAutomation ?? {}, "reminderIntervalHours") ??
      reminderIntervalHours;
    const familyEscalationHours =
      readPositiveIntegerFromRecord(familyPatientResponseAutomation ?? {}, "escalationHours") ?? escalationHours;
    const familyMaxReminders =
      readPositiveIntegerFromRecord(familyPatientResponseAutomation ?? {}, "maxReminders") ?? maxReminders;

    const familyNumericFields = [
      [`familyPolicies.${family}.stageSlaHours.received`, familyReceived],
      [`familyPolicies.${family}.stageSlaHours.underReview`, familyUnderReview],
      [`familyPolicies.${family}.stageSlaHours.paymentPending`, familyPaymentPending],
      [`familyPolicies.${family}.stageSlaHours.readyForFulfillment`, familyReadyForFulfillment],
      [`familyPolicies.${family}.escalationPolicy.staleBlockedHours`, familyStaleBlockedHours],
      [`familyPolicies.${family}.escalationPolicy.stalePausedHours`, familyStalePausedHours],
      [`familyPolicies.${family}.patientResponseAutomation.reminderIntervalHours`, familyReminderIntervalHours],
      [`familyPolicies.${family}.patientResponseAutomation.escalationHours`, familyEscalationHours],
      [`familyPolicies.${family}.patientResponseAutomation.maxReminders`, familyMaxReminders]
    ] as const;

    for (const [field, fieldValue] of familyNumericFields) {
      if (fieldValue === undefined) {
        errors.push(`${field} must be an integer greater than or equal to 1.`);
      }
    }

    if (
      familyReminderIntervalHours !== undefined &&
      familyEscalationHours !== undefined &&
      familyReminderIntervalHours > familyEscalationHours
    ) {
      errors.push(
        `familyPolicies.${family}.patientResponseAutomation.reminderIntervalHours cannot be greater than familyPolicies.${family}.patientResponseAutomation.escalationHours.`
      );
    }

    summary[family] = {
      stageSlaHours: {
        received: familyReceived as number,
        underReview: familyUnderReview as number,
        paymentPending: familyPaymentPending as number,
        readyForFulfillment: familyReadyForFulfillment as number
      },
      escalationPolicy: {
        staleBlockedHours: familyStaleBlockedHours as number,
        stalePausedHours: familyStalePausedHours as number
      },
      patientResponseAutomation: {
        reminderIntervalHours: familyReminderIntervalHours as number,
        escalationHours: familyEscalationHours as number,
        maxReminders: familyMaxReminders as number
      }
    };

    return summary;
  }, {} as UpdateOperationalWorkflowPolicyInput["familyPolicies"]);

  if (errors.length > 0) {
    return { success: false, errors };
  }

  return {
    success: true,
    data: {
      stageSlaHours: {
        received: received as number,
        underReview: underReview as number,
        paymentPending: paymentPending as number,
        readyForFulfillment: readyForFulfillment as number
      },
      escalationPolicy: {
        staleBlockedHours: staleBlockedHours as number,
        stalePausedHours: stalePausedHours as number
      },
      patientResponseAutomation: {
        reminderIntervalHours: reminderIntervalHours as number,
        escalationHours: escalationHours as number,
        maxReminders: maxReminders as number
      },
      familyPolicies: validatedFamilyPolicies
    }
  };
}

export function validateIntakeInput(value: unknown): ValidationResult<CreateIntakeSubmissionInput> {
  if (!isRecord(value)) {
    return { success: false, errors: ["Request body must be a JSON object."] };
  }

  const firstName = readString(value, "firstName");
  const lastName = readString(value, "lastName");
  const email = readString(value, "email").toLowerCase();
  const phone = readString(value, "phone");
  const dateOfBirth = readString(value, "dateOfBirth");
  const insurancePayerName = readString(value, "insurancePayerName");
  const insuranceMemberId = readString(value, "insuranceMemberId");
  const insuranceGroupNumber = readString(value, "insuranceGroupNumber");
  const notificationPreferencesRecord = readNestedRecord(value, "notificationPreferences");
  const sourceMetadataRecord = readNestedRecord(value, "sourceMetadata");
  const medicationName = readString(value, "medicationName");
  const prescriptionNotes = readString(value, "prescriptionNotes");
  const quantityValue = value.quantity;
  const quantity = typeof quantityValue === "number" ? quantityValue : Number(quantityValue);

  const errors: string[] = [];
  const sourceMetadata = validateSourceMetadata(sourceMetadataRecord, errors);

  if (!firstName) errors.push("First name is required.");
  if (!lastName) errors.push("Last name is required.");
  if (!email || !email.includes("@")) errors.push("A valid email is required.");
  if (!phone) errors.push("Phone is required.");
  if (!dateOfBirth || Number.isNaN(Date.parse(dateOfBirth))) errors.push("A valid date of birth is required.");
  if (!insurancePayerName) errors.push("Insurance payer name is required.");
  if (!insuranceMemberId) errors.push("Insurance member ID is required.");
  if (!medicationName) errors.push("Medication name is required.");
  if (!prescriptionNotes) errors.push("Prescription notes are required.");
  if (!Number.isInteger(quantity) || quantity <= 0) errors.push("Quantity must be a positive whole number.");

  if (errors.length > 0) {
    return { success: false, errors };
  }

  return {
    success: true,
    data: {
      firstName,
      lastName,
        email,
        phone,
        dateOfBirth,
      insurancePayerName,
      insuranceMemberId,
      insuranceGroupNumber: insuranceGroupNumber || undefined,
      notificationPreferences: {
        emailEnabled: readBoolean(notificationPreferencesRecord ?? {}, "emailEnabled") ?? true,
        smsEnabled: readBoolean(notificationPreferencesRecord ?? {}, "smsEnabled") ?? true
      },
      sourceMetadata,
      medicationName,
      quantity,
      prescriptionNotes
    }
  };
}

function validateSourceMetadata(
  value: Record<string, unknown> | undefined,
  errors: string[]
): CreateIntakeSubmissionInput["sourceMetadata"] {
  if (!value) {
    return undefined;
  }

  const originatorRole = readString(value, "originatorRole");
  const sourceChannel = readString(value, "sourceChannel");
  const receivedAt = readString(value, "receivedAt");
  const sourceLabel = readString(value, "sourceLabel");
  const externalReferenceId = readString(value, "externalReferenceId");
  const receivedBy = readString(value, "receivedBy");
  const prescriberRecord = readNestedRecord(value, "prescriber");

  if (
    originatorRole &&
    !validPrescriptionOriginatorRoles.includes(originatorRole as (typeof validPrescriptionOriginatorRoles)[number])
  ) {
    errors.push(`sourceMetadata.originatorRole must be one of: ${validPrescriptionOriginatorRoles.join(", ")}.`);
  }

  if (
    sourceChannel &&
    !validPrescriptionSourceChannels.includes(sourceChannel as (typeof validPrescriptionSourceChannels)[number])
  ) {
    errors.push(`sourceMetadata.sourceChannel must be one of: ${validPrescriptionSourceChannels.join(", ")}.`);
  }

  if (receivedAt && Number.isNaN(Date.parse(receivedAt))) {
    errors.push("sourceMetadata.receivedAt must be a valid ISO date-time.");
  }

  const prescriberName = readString(prescriberRecord ?? {}, "prescriberName");
  const practiceName = readString(prescriberRecord ?? {}, "practiceName");
  const npi = readString(prescriberRecord ?? {}, "npi");
  const email = readString(prescriberRecord ?? {}, "email").toLowerCase();
  const phone = readString(prescriberRecord ?? {}, "phone");
  const fax = readString(prescriberRecord ?? {}, "fax");
  const ehrMailbox = readString(prescriberRecord ?? {}, "ehrMailbox");

  if (!originatorRole) {
    errors.push("sourceMetadata.originatorRole is required when source metadata is provided.");
  }

  if (!sourceChannel) {
    errors.push("sourceMetadata.sourceChannel is required when source metadata is provided.");
  }

  if (prescriberRecord && !prescriberName) {
    errors.push("sourceMetadata.prescriber.prescriberName is required when prescriber metadata is provided.");
  }

  if (email && !email.includes("@")) {
    errors.push("sourceMetadata.prescriber.email must be a valid email address.");
  }

  if (!originatorRole || !sourceChannel) {
    return undefined;
  }

  return {
    originatorRole: originatorRole as "patient" | "prescriber" | "pharmacy",
    sourceChannel: sourceChannel as "patient_portal" | "provider_portal" | "ehr" | "fax" | "phone" | "api" | "paper" | "other",
    ...(receivedAt ? { receivedAt } : {}),
    ...(sourceLabel ? { sourceLabel } : {}),
    ...(externalReferenceId ? { externalReferenceId } : {}),
    ...(receivedBy ? { receivedBy } : {}),
    ...(prescriberRecord
      ? {
          prescriber: {
            prescriberName,
            ...(practiceName ? { practiceName } : {}),
            ...(npi ? { npi } : {}),
            ...(email ? { email } : {}),
            ...(phone ? { phone } : {}),
            ...(fax ? { fax } : {}),
            ...(ehrMailbox ? { ehrMailbox } : {})
          }
        }
      : {})
  };
}

export function validatePrescriberIntakeInput(
  value: unknown
): ValidationResult<CreatePrescriberIntakeSubmissionInput> {
  const base = validateIntakeInput(value);

  if (!base.success) {
    return base;
  }

  const sourceMetadata = base.data.sourceMetadata;
  const errors: string[] = [];
  const allowedPrescriberSourceChannels = ["provider_portal", "ehr", "fax", "phone", "api", "other"] as const;

  if (!sourceMetadata) {
    errors.push("sourceMetadata is required for provider intake.");
  } else {
    if (sourceMetadata.originatorRole !== "prescriber") {
      errors.push("sourceMetadata.originatorRole must be prescriber for provider intake.");
    }

    if (
      !sourceMetadata.sourceChannel ||
      !allowedPrescriberSourceChannels.includes(
        sourceMetadata.sourceChannel as (typeof allowedPrescriberSourceChannels)[number]
      )
    ) {
      errors.push(
        `sourceMetadata.sourceChannel must be one of: ${allowedPrescriberSourceChannels.join(", ")} for provider intake.`
      );
    }

    if (!sourceMetadata.prescriber?.prescriberName) {
      errors.push("sourceMetadata.prescriber.prescriberName is required for provider intake.");
    }

    const prescriberEmail = sourceMetadata.prescriber?.email || sourceMetadata.prescriber?.ehrMailbox;

    if (!prescriberEmail || !prescriberEmail.includes("@")) {
      errors.push("sourceMetadata.prescriber.email or sourceMetadata.prescriber.ehrMailbox must be a valid email for provider intake notifications.");
    }
  }

  if (errors.length > 0) {
    return { success: false, errors };
  }

  return {
    success: true,
    data: {
      ...base.data,
      sourceMetadata: {
        ...sourceMetadata,
        originatorRole: "prescriber"
      }
    } as CreatePrescriberIntakeSubmissionInput
  };
}

export function validateStatusUpdate(value: unknown): ValidationResult<UpdatePrescriptionStatusInput> {
  if (!isRecord(value)) {
    return { success: false, errors: ["Request body must be a JSON object."] };
  }

  const status = parsePrescriptionStatus(readString(value, "status"));
  const note = readString(value, "note");
  const shipmentCarrier = readString(value, "shipmentCarrier");
  const trackingNumber = readString(value, "trackingNumber");
  const estimatedDeliveryDate = readString(value, "estimatedDeliveryDate");
  const errors: string[] = [];

  if (!status) {
    return {
      success: false,
      errors: [`Status must be one of: ${validStatuses.join(", ")}.`]
    };
  }

  if (estimatedDeliveryDate && Number.isNaN(Date.parse(estimatedDeliveryDate))) {
    errors.push("Estimated delivery date must be a valid date.");
  }

  if (status === "shipped") {
    if (!shipmentCarrier) {
      errors.push("Shipment carrier is required when marking a prescription as shipped.");
    }

    if (!trackingNumber) {
      errors.push("Tracking number is required when marking a prescription as shipped.");
    }
  }

  if (errors.length > 0) {
    return {
      success: false,
      errors
    };
  }

  return {
    success: true,
    data: {
      status,
      note: note || undefined,
      shipmentCarrier: shipmentCarrier || undefined,
      trackingNumber: trackingNumber || undefined,
      estimatedDeliveryDate: estimatedDeliveryDate || undefined
    }
  };
}

export function validateWorkflowUpdate(value: unknown): ValidationResult<UpdatePrescriptionWorkflowInput> {
  if (!isRecord(value)) {
    return { success: false, errors: ["Request body must be a JSON object."] };
  }

  const workflowState = parsePrescriptionWorkflowState(readString(value, "workflowState"));
  const reasonValue = readString(value, "reason");
  const reason = reasonValue ? (reasonValue as PrescriptionWorkflowReason) : undefined;
  const insuranceIssueSubtypeValue = readString(value, "insuranceIssueSubtype");
  const insuranceIssueSubtype = insuranceIssueSubtypeValue
    ? (insuranceIssueSubtypeValue as InsuranceIssueSubtype)
    : undefined;
  const prescriberIssueSubtypeValue = readString(value, "prescriberIssueSubtype");
  const prescriberIssueSubtype = prescriberIssueSubtypeValue
    ? (prescriberIssueSubtypeValue as PrescriberIssueSubtype)
    : undefined;
  const inventoryIssueSubtypeValue = readString(value, "inventoryIssueSubtype");
  const inventoryIssueSubtype = inventoryIssueSubtypeValue
    ? (inventoryIssueSubtypeValue as InventoryIssueSubtype)
    : undefined;
  const schedulingFulfillmentIssueSubtypeValue = readString(value, "schedulingFulfillmentIssueSubtype");
  const schedulingFulfillmentIssueSubtype = schedulingFulfillmentIssueSubtypeValue
    ? (schedulingFulfillmentIssueSubtypeValue as SchedulingFulfillmentIssueSubtype)
    : undefined;
  const shipmentIssueSubtypeValue = readString(value, "shipmentIssueSubtype");
  const shipmentIssueSubtype = shipmentIssueSubtypeValue ? (shipmentIssueSubtypeValue as ShipmentIssueSubtype) : undefined;
  const note = readString(value, "note");
  const patientFacingAsk = readString(value, "patientFacingAsk");
  const snoozedUntil = readString(value, "snoozedUntil");
  const errors: string[] = [];

  if (!workflowState) {
    return {
      success: false,
      errors: [`Workflow state must be one of: ${validWorkflowStates.join(", ")}.`]
    };
  }

  if (reason && !validWorkflowReasons.includes(reason)) {
    errors.push(`Workflow reason must be one of: ${validWorkflowReasons.join(", ")}.`);
  }

  if (insuranceIssueSubtype && !validInsuranceIssueSubtypes.includes(insuranceIssueSubtype)) {
    errors.push(`Insurance issue subtype must be one of: ${validInsuranceIssueSubtypes.join(", ")}.`);
  }

  if (prescriberIssueSubtype && !validPrescriberIssueSubtypes.includes(prescriberIssueSubtype)) {
    errors.push(`Prescriber issue subtype must be one of: ${validPrescriberIssueSubtypes.join(", ")}.`);
  }

  if (inventoryIssueSubtype && !validInventoryIssueSubtypes.includes(inventoryIssueSubtype)) {
    errors.push(`Inventory issue subtype must be one of: ${validInventoryIssueSubtypes.join(", ")}.`);
  }

  if (
    schedulingFulfillmentIssueSubtype &&
    !validSchedulingFulfillmentIssueSubtypes.includes(schedulingFulfillmentIssueSubtype)
  ) {
    errors.push(
      `Scheduling or fulfillment issue subtype must be one of: ${validSchedulingFulfillmentIssueSubtypes.join(", ")}.`
    );
  }

  if (shipmentIssueSubtype && !validShipmentIssueSubtypes.includes(shipmentIssueSubtype)) {
    errors.push(`Shipment issue subtype must be one of: ${validShipmentIssueSubtypes.join(", ")}.`);
  }

  if ((workflowState === "paused" || workflowState === "blocked") && !reason) {
    errors.push("A workflow reason is required when pausing or blocking a prescription.");
  }

  if ((workflowState === "paused" || workflowState === "blocked") && !note) {
    errors.push("A workflow note is required when pausing or blocking a prescription.");
  }

  if (
    (workflowState === "paused" || workflowState === "blocked") &&
    (reason === "patient_response" || reason === "payment_outreach") &&
    !patientFacingAsk
  ) {
    errors.push("A patient-facing ask is required when the prescription is waiting on a patient or payment response.");
  }

  if ((workflowState === "paused" || workflowState === "blocked") && reason === "insurance_issue" && !insuranceIssueSubtype) {
    errors.push("An insurance issue subtype is required for insurance blockers.");
  }

  if ((workflowState === "paused" || workflowState === "blocked") && reason === "provider_question" && !prescriberIssueSubtype) {
    errors.push("A prescriber issue subtype is required for prescriber blockers.");
  }

  if ((workflowState === "paused" || workflowState === "blocked") && reason === "inventory_shortage" && !inventoryIssueSubtype) {
    errors.push("An inventory issue subtype is required for inventory blockers.");
  }

  if (
    (workflowState === "paused" || workflowState === "blocked") &&
    reason === "fulfillment_delay" &&
    !schedulingFulfillmentIssueSubtype
  ) {
    errors.push("A scheduling or fulfillment subtype is required for fulfillment blockers.");
  }

  if ((workflowState === "paused" || workflowState === "blocked") && reason === "shipment_exception" && !shipmentIssueSubtype) {
    errors.push("A shipment issue subtype is required for shipment blockers.");
  }

  if (workflowState === "paused" && !snoozedUntil) {
    errors.push("A snoozed-until time is required when pausing a prescription.");
  }

  if (snoozedUntil && Number.isNaN(Date.parse(snoozedUntil))) {
    errors.push("Snoozed-until must be a valid date.");
  }

  if (workflowState !== "paused" && snoozedUntil) {
    errors.push("Snoozed-until is only allowed when pausing a prescription.");
  }

  if (errors.length > 0) {
    return { success: false, errors };
  }

  return {
    success: true,
    data: {
      workflowState,
      reason,
      insuranceIssueSubtype,
      prescriberIssueSubtype,
      inventoryIssueSubtype,
      schedulingFulfillmentIssueSubtype,
      shipmentIssueSubtype,
      note: note || undefined,
      patientFacingAsk: patientFacingAsk || undefined,
      snoozedUntil: snoozedUntil || undefined
    }
  };
}

export function validatePayerOutreachAttempt(
  value: unknown
): ValidationResult<{ channel: PayerOutreachChannel; note: string; insuranceIssueSubtype?: InsuranceIssueSubtype }> {
  if (!isRecord(value)) {
    return { success: false, errors: ["Request body must be a JSON object."] };
  }

  const channel = readString(value, "channel") as PayerOutreachChannel;
  const note = readString(value, "note");
  const insuranceIssueSubtypeValue = readString(value, "insuranceIssueSubtype");
  const insuranceIssueSubtype = insuranceIssueSubtypeValue
    ? (insuranceIssueSubtypeValue as InsuranceIssueSubtype)
    : undefined;
  const errors: string[] = [];

  if (!validPayerOutreachChannels.includes(channel)) {
    errors.push(`Payer outreach channel must be one of: ${validPayerOutreachChannels.join(", ")}.`);
  }

  if (insuranceIssueSubtype && !validInsuranceIssueSubtypes.includes(insuranceIssueSubtype)) {
    errors.push(`Insurance issue subtype must be one of: ${validInsuranceIssueSubtypes.join(", ")}.`);
  }

  if (!note) {
    errors.push("A payer outreach note is required.");
  }

  if (errors.length > 0) {
    return { success: false, errors };
  }

  return {
    success: true,
    data: {
      channel,
      note,
      insuranceIssueSubtype
    }
  };
}

export function validateInsuranceResolution(
  value: unknown
): ValidationResult<{
  resolution: InsuranceResolution;
  note?: string;
  patientFacingAsk?: string;
  channel?: PayerOutreachChannel;
  insuranceIssueSubtype?: InsuranceIssueSubtype;
}> {
  if (!isRecord(value)) {
    return { success: false, errors: ["Request body must be a JSON object."] };
  }

  const resolution = readString(value, "resolution") as InsuranceResolution;
  const note = readString(value, "note");
  const patientFacingAsk = readString(value, "patientFacingAsk");
  const channelValue = readString(value, "channel");
  const channel = channelValue ? (channelValue as PayerOutreachChannel) : undefined;
  const insuranceIssueSubtypeValue = readString(value, "insuranceIssueSubtype");
  const insuranceIssueSubtype = insuranceIssueSubtypeValue
    ? (insuranceIssueSubtypeValue as InsuranceIssueSubtype)
    : undefined;
  const errors: string[] = [];

  if (!validInsuranceResolutions.includes(resolution)) {
    errors.push(`Insurance resolution must be one of: ${validInsuranceResolutions.join(", ")}.`);
  }

  if (channel && !validPayerOutreachChannels.includes(channel)) {
    errors.push(`Payer outreach channel must be one of: ${validPayerOutreachChannels.join(", ")}.`);
  }

  if (insuranceIssueSubtype && !validInsuranceIssueSubtypes.includes(insuranceIssueSubtype)) {
    errors.push(`Insurance issue subtype must be one of: ${validInsuranceIssueSubtypes.join(", ")}.`);
  }

  if (!note) {
    errors.push("An insurance resolution note is required.");
  }

  if (resolution === "patient_action_required" && !patientFacingAsk) {
    errors.push("A patient-facing ask is required for insurance outcomes that need patient action.");
  }

  if (errors.length > 0) {
    return { success: false, errors };
  }

  return {
    success: true,
    data: {
      resolution,
      note: note || undefined,
      patientFacingAsk: patientFacingAsk || undefined,
      channel,
      insuranceIssueSubtype
    }
  };
}

export function validatePrescriberOutreachAttempt(
  value: unknown
): ValidationResult<{ channel: PrescriberOutreachChannel; note: string; prescriberIssueSubtype?: PrescriberIssueSubtype }> {
  if (!isRecord(value)) {
    return { success: false, errors: ["Request body must be a JSON object."] };
  }

  const channel = readString(value, "channel") as PrescriberOutreachChannel;
  const note = readString(value, "note");
  const prescriberIssueSubtypeValue = readString(value, "prescriberIssueSubtype");
  const prescriberIssueSubtype = prescriberIssueSubtypeValue
    ? (prescriberIssueSubtypeValue as PrescriberIssueSubtype)
    : undefined;
  const errors: string[] = [];

  if (!validPrescriberOutreachChannels.includes(channel)) {
    errors.push(`Prescriber outreach channel must be one of: ${validPrescriberOutreachChannels.join(", ")}.`);
  }

  if (prescriberIssueSubtype && !validPrescriberIssueSubtypes.includes(prescriberIssueSubtype)) {
    errors.push(`Prescriber issue subtype must be one of: ${validPrescriberIssueSubtypes.join(", ")}.`);
  }

  if (!note) {
    errors.push("A prescriber outreach note is required.");
  }

  if (errors.length > 0) {
    return { success: false, errors };
  }

  return {
    success: true,
    data: {
      channel,
      note,
      prescriberIssueSubtype
    }
  };
}

export function validatePrescriberResolution(
  value: unknown
): ValidationResult<{
  resolution: PrescriberResolution;
  note?: string;
  patientFacingAsk?: string;
  channel?: PrescriberOutreachChannel;
  prescriberIssueSubtype?: PrescriberIssueSubtype;
}> {
  if (!isRecord(value)) {
    return { success: false, errors: ["Request body must be a JSON object."] };
  }

  const resolution = readString(value, "resolution") as PrescriberResolution;
  const note = readString(value, "note");
  const patientFacingAsk = readString(value, "patientFacingAsk");
  const channelValue = readString(value, "channel");
  const channel = channelValue ? (channelValue as PrescriberOutreachChannel) : undefined;
  const prescriberIssueSubtypeValue = readString(value, "prescriberIssueSubtype");
  const prescriberIssueSubtype = prescriberIssueSubtypeValue
    ? (prescriberIssueSubtypeValue as PrescriberIssueSubtype)
    : undefined;
  const errors: string[] = [];

  if (!validPrescriberResolutions.includes(resolution)) {
    errors.push(`Prescriber resolution must be one of: ${validPrescriberResolutions.join(", ")}.`);
  }

  if (channel && !validPrescriberOutreachChannels.includes(channel)) {
    errors.push(`Prescriber outreach channel must be one of: ${validPrescriberOutreachChannels.join(", ")}.`);
  }

  if (prescriberIssueSubtype && !validPrescriberIssueSubtypes.includes(prescriberIssueSubtype)) {
    errors.push(`Prescriber issue subtype must be one of: ${validPrescriberIssueSubtypes.join(", ")}.`);
  }

  if (!note) {
    errors.push("A prescriber resolution note is required.");
  }

  if (resolution === "patient_action_required" && !patientFacingAsk) {
    errors.push("A patient-facing ask is required for prescriber outcomes that need patient action.");
  }

  if (errors.length > 0) {
    return { success: false, errors };
  }

  return {
    success: true,
    data: {
      resolution,
      note: note || undefined,
      patientFacingAsk: patientFacingAsk || undefined,
      channel,
      prescriberIssueSubtype
    }
  };
}

export function validateSupplierOutreachAttempt(
  value: unknown
): ValidationResult<{
  channel: (typeof validSupplierOutreachChannels)[number];
  note: string;
  inventoryIssueSubtype?: InventoryIssueSubtype;
}> {
  if (!isRecord(value)) {
    return { success: false, errors: ["Request body must be a JSON object."] };
  }

  const channel = readString(value, "channel") as (typeof validSupplierOutreachChannels)[number];
  const note = readString(value, "note");
  const inventoryIssueSubtypeValue = readString(value, "inventoryIssueSubtype");
  const inventoryIssueSubtype = inventoryIssueSubtypeValue
    ? (inventoryIssueSubtypeValue as InventoryIssueSubtype)
    : undefined;
  const errors: string[] = [];

  if (!validSupplierOutreachChannels.includes(channel)) {
    errors.push(`Supplier outreach channel must be one of: ${validSupplierOutreachChannels.join(", ")}.`);
  }

  if (inventoryIssueSubtype && !validInventoryIssueSubtypes.includes(inventoryIssueSubtype)) {
    errors.push(`Inventory issue subtype must be one of: ${validInventoryIssueSubtypes.join(", ")}.`);
  }

  if (!note) {
    errors.push("A supplier outreach note is required.");
  }

  if (errors.length > 0) {
    return { success: false, errors };
  }

  return {
    success: true,
    data: { channel, note, inventoryIssueSubtype }
  };
}

export function validateInventoryResolution(
  value: unknown
): ValidationResult<{
  resolution: InventoryResolution;
  note?: string;
  patientFacingAsk?: string;
  channel?: (typeof validSupplierOutreachChannels)[number];
  inventoryIssueSubtype?: InventoryIssueSubtype;
}> {
  if (!isRecord(value)) {
    return { success: false, errors: ["Request body must be a JSON object."] };
  }

  const resolution = readString(value, "resolution") as InventoryResolution;
  const note = readString(value, "note");
  const patientFacingAsk = readString(value, "patientFacingAsk");
  const channelValue = readString(value, "channel");
  const channel = channelValue ? (channelValue as (typeof validSupplierOutreachChannels)[number]) : undefined;
  const inventoryIssueSubtypeValue = readString(value, "inventoryIssueSubtype");
  const inventoryIssueSubtype = inventoryIssueSubtypeValue
    ? (inventoryIssueSubtypeValue as InventoryIssueSubtype)
    : undefined;
  const errors: string[] = [];

  if (!validInventoryResolutions.includes(resolution)) {
    errors.push(`Inventory resolution must be one of: ${validInventoryResolutions.join(", ")}.`);
  }

  if (channel && !validSupplierOutreachChannels.includes(channel)) {
    errors.push(`Supplier outreach channel must be one of: ${validSupplierOutreachChannels.join(", ")}.`);
  }

  if (inventoryIssueSubtype && !validInventoryIssueSubtypes.includes(inventoryIssueSubtype)) {
    errors.push(`Inventory issue subtype must be one of: ${validInventoryIssueSubtypes.join(", ")}.`);
  }

  if (!note) {
    errors.push("An inventory resolution note is required.");
  }

  if (resolution === "patient_action_required" && !patientFacingAsk) {
    errors.push("A patient-facing ask is required for inventory outcomes that need patient action.");
  }

  if (errors.length > 0) {
    return { success: false, errors };
  }

  return {
    success: true,
    data: { resolution, note: note || undefined, patientFacingAsk: patientFacingAsk || undefined, channel, inventoryIssueSubtype }
  };
}

export function validateSchedulingOutreachAttempt(
  value: unknown
): ValidationResult<{
  channel: SchedulingOutreachChannel;
  note: string;
  schedulingFulfillmentIssueSubtype?: SchedulingFulfillmentIssueSubtype;
}> {
  if (!isRecord(value)) {
    return { success: false, errors: ["Request body must be a JSON object."] };
  }

  const channel = readString(value, "channel") as SchedulingOutreachChannel;
  const note = readString(value, "note");
  const subtypeValue = readString(value, "schedulingFulfillmentIssueSubtype");
  const schedulingFulfillmentIssueSubtype = subtypeValue
    ? (subtypeValue as SchedulingFulfillmentIssueSubtype)
    : undefined;
  const errors: string[] = [];

  if (!validSchedulingOutreachChannels.includes(channel)) {
    errors.push(`Scheduling outreach channel must be one of: ${validSchedulingOutreachChannels.join(", ")}.`);
  }

  if (
    schedulingFulfillmentIssueSubtype &&
    !validSchedulingFulfillmentIssueSubtypes.includes(schedulingFulfillmentIssueSubtype)
  ) {
    errors.push(
      `Scheduling or fulfillment issue subtype must be one of: ${validSchedulingFulfillmentIssueSubtypes.join(", ")}.`
    );
  }

  if (!note) {
    errors.push("A scheduling outreach note is required.");
  }

  if (errors.length > 0) {
    return { success: false, errors };
  }

  return {
    success: true,
    data: { channel, note, schedulingFulfillmentIssueSubtype }
  };
}

export function validateSchedulingFulfillmentResolution(
  value: unknown
): ValidationResult<{
  resolution: SchedulingFulfillmentResolution;
  note?: string;
  patientFacingAsk?: string;
  channel?: SchedulingOutreachChannel;
  schedulingFulfillmentIssueSubtype?: SchedulingFulfillmentIssueSubtype;
}> {
  if (!isRecord(value)) {
    return { success: false, errors: ["Request body must be a JSON object."] };
  }

  const resolution = readString(value, "resolution") as SchedulingFulfillmentResolution;
  const note = readString(value, "note");
  const patientFacingAsk = readString(value, "patientFacingAsk");
  const channelValue = readString(value, "channel");
  const channel = channelValue ? (channelValue as SchedulingOutreachChannel) : undefined;
  const subtypeValue = readString(value, "schedulingFulfillmentIssueSubtype");
  const schedulingFulfillmentIssueSubtype = subtypeValue
    ? (subtypeValue as SchedulingFulfillmentIssueSubtype)
    : undefined;
  const errors: string[] = [];

  if (!validSchedulingFulfillmentResolutions.includes(resolution)) {
    errors.push(
      `Scheduling or fulfillment resolution must be one of: ${validSchedulingFulfillmentResolutions.join(", ")}.`
    );
  }

  if (channel && !validSchedulingOutreachChannels.includes(channel)) {
    errors.push(`Scheduling outreach channel must be one of: ${validSchedulingOutreachChannels.join(", ")}.`);
  }

  if (
    schedulingFulfillmentIssueSubtype &&
    !validSchedulingFulfillmentIssueSubtypes.includes(schedulingFulfillmentIssueSubtype)
  ) {
    errors.push(
      `Scheduling or fulfillment issue subtype must be one of: ${validSchedulingFulfillmentIssueSubtypes.join(", ")}.`
    );
  }

  if (!note) {
    errors.push("A scheduling or fulfillment resolution note is required.");
  }

  if (resolution === "patient_action_required" && !patientFacingAsk) {
    errors.push("A patient-facing ask is required for scheduling outcomes that need patient action.");
  }

  if (errors.length > 0) {
    return { success: false, errors };
  }

  return {
    success: true,
    data: {
      resolution,
      note: note || undefined,
      patientFacingAsk: patientFacingAsk || undefined,
      channel,
      schedulingFulfillmentIssueSubtype
    }
  };
}

export function validateCarrierOutreachAttempt(
  value: unknown
): ValidationResult<{
  channel: CarrierOutreachChannel;
  note: string;
  shipmentIssueSubtype?: ShipmentIssueSubtype;
}> {
  if (!isRecord(value)) {
    return { success: false, errors: ["Request body must be a JSON object."] };
  }

  const channel = readString(value, "channel") as CarrierOutreachChannel;
  const note = readString(value, "note");
  const shipmentIssueSubtypeValue = readString(value, "shipmentIssueSubtype");
  const shipmentIssueSubtype = shipmentIssueSubtypeValue ? (shipmentIssueSubtypeValue as ShipmentIssueSubtype) : undefined;
  const errors: string[] = [];

  if (!validCarrierOutreachChannels.includes(channel)) {
    errors.push(`Carrier outreach channel must be one of: ${validCarrierOutreachChannels.join(", ")}.`);
  }

  if (shipmentIssueSubtype && !validShipmentIssueSubtypes.includes(shipmentIssueSubtype)) {
    errors.push(`Shipment issue subtype must be one of: ${validShipmentIssueSubtypes.join(", ")}.`);
  }

  if (!note) {
    errors.push("A carrier outreach note is required.");
  }

  if (errors.length > 0) {
    return { success: false, errors };
  }

  return {
    success: true,
    data: { channel, note, shipmentIssueSubtype }
  };
}

export function validateShipmentResolution(
  value: unknown
): ValidationResult<{
  resolution: ShipmentResolution;
  note?: string;
  patientFacingAsk?: string;
  channel?: CarrierOutreachChannel;
  shipmentIssueSubtype?: ShipmentIssueSubtype;
}> {
  if (!isRecord(value)) {
    return { success: false, errors: ["Request body must be a JSON object."] };
  }

  const resolution = readString(value, "resolution") as ShipmentResolution;
  const note = readString(value, "note");
  const patientFacingAsk = readString(value, "patientFacingAsk");
  const channelValue = readString(value, "channel");
  const channel = channelValue ? (channelValue as CarrierOutreachChannel) : undefined;
  const shipmentIssueSubtypeValue = readString(value, "shipmentIssueSubtype");
  const shipmentIssueSubtype = shipmentIssueSubtypeValue ? (shipmentIssueSubtypeValue as ShipmentIssueSubtype) : undefined;
  const errors: string[] = [];

  if (!validShipmentResolutions.includes(resolution)) {
    errors.push(`Shipment resolution must be one of: ${validShipmentResolutions.join(", ")}.`);
  }

  if (channel && !validCarrierOutreachChannels.includes(channel)) {
    errors.push(`Carrier outreach channel must be one of: ${validCarrierOutreachChannels.join(", ")}.`);
  }

  if (shipmentIssueSubtype && !validShipmentIssueSubtypes.includes(shipmentIssueSubtype)) {
    errors.push(`Shipment issue subtype must be one of: ${validShipmentIssueSubtypes.join(", ")}.`);
  }

  if (!note) {
    errors.push("A shipment resolution note is required.");
  }

  if (resolution === "patient_action_required" && !patientFacingAsk) {
    errors.push("A patient-facing ask is required for shipment outcomes that need patient action.");
  }

  if (errors.length > 0) {
    return { success: false, errors };
  }

  return {
    success: true,
    data: { resolution, note: note || undefined, patientFacingAsk: patientFacingAsk || undefined, channel, shipmentIssueSubtype }
  };
}

export function validatePatientResponse(value: unknown): ValidationResult<{ message: string }> {
  if (!isRecord(value)) {
    return { success: false, errors: ["Request body must be a JSON object."] };
  }

  const message = readString(value, "message");

  if (!message) {
    return { success: false, errors: ["A response message is required."] };
  }

  if (message.length < 5) {
    return { success: false, errors: ["Response message must be at least 5 characters long."] };
  }

  return {
    success: true,
    data: { message }
  };
}

export function validatePatientNotificationPreferences(
  value: unknown
): ValidationResult<UpdatePatientNotificationPreferencesInput> {
  if (!isRecord(value)) {
    return { success: false, errors: ["Request body must be a JSON object."] };
  }

  const dateOfBirth = readString(value, "dateOfBirth");
  const emailEnabled = readBoolean(value, "emailEnabled");
  const smsEnabled = readBoolean(value, "smsEnabled");
  const errors: string[] = [];

  if (!dateOfBirth || Number.isNaN(Date.parse(dateOfBirth))) {
    errors.push("A valid date of birth is required.");
  }

  if (emailEnabled === undefined) {
    errors.push("emailEnabled must be true or false.");
  }

  if (smsEnabled === undefined) {
    errors.push("smsEnabled must be true or false.");
  }

  if (errors.length > 0) {
    return { success: false, errors };
  }

  return {
    success: true,
    data: {
      dateOfBirth,
      emailEnabled: emailEnabled as boolean,
      smsEnabled: smsEnabled as boolean
    }
  };
}

export function validatePatientPrescriptionLookup(
  value: unknown
): ValidationResult<LookupPatientPrescriptionInput> {
  if (!isRecord(value)) {
    return { success: false, errors: ["Request body must be a JSON object."] };
  }

  const prescriptionId = readString(value, "prescriptionId");
  const dateOfBirth = readString(value, "dateOfBirth");
  const errors: string[] = [];

  if (!prescriptionId) {
    errors.push("Prescription ID is required.");
  }

  if (!dateOfBirth || Number.isNaN(Date.parse(dateOfBirth))) {
    errors.push("A valid date of birth is required.");
  }

  if (errors.length > 0) {
    return { success: false, errors };
  }

  return {
    success: true,
    data: {
      prescriptionId,
      dateOfBirth
    }
  };
}

export function validateShipmentProgressUpdate(
  value: unknown
): ValidationResult<{ shipmentProgress: ShipmentProgress; note?: string }> {
  if (!isRecord(value)) {
    return { success: false, errors: ["Request body must be a JSON object."] };
  }

  const shipmentProgress = readString(value, "shipmentProgress") as ShipmentProgress;
  const note = readString(value, "note");
  const errors: string[] = [];

  if (!validShipmentProgresses.includes(shipmentProgress)) {
    errors.push(`Shipment progress must be one of: ${validShipmentProgresses.join(", ")}.`);
  }

  return errors.length > 0
    ? { success: false, errors }
    : {
        success: true,
        data: {
          shipmentProgress,
          note: note || undefined
        }
      };
}

export function validateRefillRequest(value: unknown): ValidationResult<RequestRefillInput> {
  if (!isRecord(value)) {
    return { success: false, errors: ["Request body must be a JSON object."] };
  }

  const dateOfBirth = readString(value, "dateOfBirth");
  const note = readString(value, "note");
  const quantityValue = readPositiveIntegerValue(value.quantity);
  const errors: string[] = [];

  if (!dateOfBirth || Number.isNaN(Date.parse(dateOfBirth))) {
    errors.push("A valid date of birth is required.");
  }

  if (quantityValue === undefined) {
    errors.push("Refill quantity must be a positive whole number.");
  }

  if (!note) {
    errors.push("A refill note is required.");
  } else if (note.length < 5) {
    errors.push("Refill note must be at least 5 characters long.");
  }

  if (errors.length > 0) {
    return { success: false, errors };
  }

  return {
    success: true,
    data: {
      dateOfBirth,
      quantity: quantityValue as number,
      note
    }
  };
}

export function validateOutreachAttempt(
  value: unknown
): ValidationResult<{ channel: OutreachChannel; note: string }> {
  if (!isRecord(value)) {
    return { success: false, errors: ["Request body must be a JSON object."] };
  }

  const channel = readString(value, "channel") as OutreachChannel;
  const note = readString(value, "note");
  const errors: string[] = [];

  if (!validOutreachChannels.includes(channel)) {
    errors.push(`Outreach channel must be one of: ${validOutreachChannels.join(", ")}.`);
  }

  if (!note) {
    errors.push("An outreach note is required.");
  }

  if (errors.length > 0) {
    return { success: false, errors };
  }

  return {
    success: true,
    data: { channel, note }
  };
}

export function validateOutreachResolution(
  value: unknown
): ValidationResult<{ resolution: OutreachResolution; note?: string; channel?: OutreachChannel }> {
  if (!isRecord(value)) {
    return { success: false, errors: ["Request body must be a JSON object."] };
  }

  const resolution = readString(value, "resolution") as OutreachResolution;
  const note = readString(value, "note");
  const channelValue = readString(value, "channel");
  const channel = channelValue ? (channelValue as OutreachChannel) : undefined;
  const errors: string[] = [];

  if (!validOutreachResolutions.includes(resolution)) {
    errors.push(`Resolution must be one of: ${validOutreachResolutions.join(", ")}.`);
  }

  if (channel && !validOutreachChannels.includes(channel)) {
    errors.push(`Outreach channel must be one of: ${validOutreachChannels.join(", ")}.`);
  }

  if (!note) {
    errors.push("A resolution note is required.");
  }

  if (errors.length > 0) {
    return { success: false, errors };
  }

  return {
    success: true,
    data: {
      resolution,
      note: note || undefined,
      channel
    }
  };
}

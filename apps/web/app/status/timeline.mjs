import { getPatientActionAsk } from "./action-required.mjs";

export const timelineFilterLabel = {
  progress: "Progress",
  refill: "Refill",
  shipment_recovery: "Shipment recovery",
  delivery: "Delivery"
};

const patientStatusCopy = {
  received: "We received your prescription request.",
  under_review: "Your prescription request is now under pharmacist review.",
  payment_pending: "Your prescription is waiting on payment or coverage confirmation.",
  ready_for_fulfillment: "Your prescription is approved and being prepared for fulfillment.",
  shipped: "Your prescription has shipped."
};

function formatPatientFacingText(value) {
  return value
    .split("_")
    .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1))
    .join(" ");
}

function getPatientShipmentProgressLabel(progress) {
  return formatPatientFacingText(progress);
}

function getPatientShipmentResolutionLabel(resolution) {
  return formatPatientFacingText(resolution);
}

function getPatientCarrierOutreachChannelLabel(channel) {
  return formatPatientFacingText(channel);
}

function getPatientWorkflowUpdateTitle(reason) {
  switch (reason) {
    case "insurance_issue":
      return "Coverage update";
    case "provider_question":
      return "Prescriber update";
    case "inventory_shortage":
      return "Supply update";
    case "fulfillment_delay":
      return "Delivery planning update";
    case "shipment_exception":
      return "Delivery issue update";
    case "patient_response":
      return "Patient response needed";
    case "payment_outreach":
      return "Payment update";
    case "clinical_review":
      return "Pharmacist review update";
    case "other":
    default:
      return "Prescription update";
  }
}

function getProgressSummaryForReason(reason) {
  switch (reason) {
    case "insurance_issue":
      return {
        currentIssue: "Coverage review is holding this prescription.",
        nextStep: "The pharmacy team will post the next insurance or coverage update here.",
        requiresPatientAction: false
      };
    case "provider_question":
      return {
        currentIssue: "The pharmacy team is waiting on your prescriber.",
        nextStep: "Watch for the next prescriber clarification or approval update.",
        requiresPatientAction: false
      };
    case "inventory_shortage":
      return {
        currentIssue: "Supply is still limiting progress on this prescription.",
        nextStep: "The next inventory or substitute-stock update will appear here.",
        requiresPatientAction: false
      };
    case "fulfillment_delay":
      return {
        currentIssue: "Delivery or pickup planning still needs attention.",
        nextStep: "Watch for the next delivery-planning confirmation.",
        requiresPatientAction: false
      };
    case "shipment_exception":
      return {
        currentIssue: "A delivery issue is interrupting shipment progress.",
        nextStep: "Watch for the next shipment recovery or carrier update.",
        requiresPatientAction: false
      };
    case "patient_response":
      return {
        currentIssue: "The pharmacy team still needs information from you.",
        nextStep: "Reply below or contact the pharmacy team directly so work can continue.",
        requiresPatientAction: true
      };
    case "payment_outreach":
      return {
        currentIssue: "Payment details still need confirmation.",
        nextStep: "Review the payment request and follow up with the pharmacy team if you have updated payment details.",
        requiresPatientAction: true
      };
    case "clinical_review":
      return {
        currentIssue: "A pharmacist is reviewing the prescription details.",
        nextStep: "Watch for the next pharmacist review milestone.",
        requiresPatientAction: false
      };
    case "other":
    default:
      return {
        currentIssue: "The pharmacy team is tracking an active prescription update.",
        nextStep: "The pharmacy team will post the next workflow update here as soon as work can continue.",
        requiresPatientAction: false
      };
  }
}

function getProgressSummaryForEntry(entry, prescription) {
  if (entry.kind === "patient_response") {
    return {
      currentIssue:
        entry.responseKind === "shipment_confirmation"
          ? "Your delivery confirmation has been received."
          : entry.responseKind === "payment_follow_up"
            ? "Your payment update has been received."
            : "Your response has been received.",
      nextStep:
        prescription?.workflowState === "pending"
          ? "A pharmacist is reviewing your update now and will post the next step here."
          : "The pharmacy team is reviewing your update and will post the next step here.",
      requiresPatientAction: false
    };
  }

  if (entry.kind === "patient_response_reminder") {
    return {
      currentIssue: "The pharmacy team is still waiting on your reply.",
      nextStep:
        prescription
          ? getPatientActionAsk(
              prescription,
              "Reply below or contact the pharmacy team directly so work can continue."
            )
          : "Reply below or contact the pharmacy team directly so work can continue.",
      requiresPatientAction: true
    };
  }

  if (entry.kind === "patient_response_escalated") {
    return {
      currentIssue: "Your reply is still needed and the request has been escalated.",
      nextStep:
        prescription
          ? getPatientActionAsk(
              prescription,
              "Reply below or contact the pharmacy team directly so the escalated follow-up can move forward."
            )
          : "Reply below or contact the pharmacy team directly so the escalated follow-up can move forward.",
      requiresPatientAction: true
    };
  }

  if (entry.kind === "workflow") {
    return getProgressSummaryForReason(entry.reason);
  }

  return {
    currentIssue: "Prescription progress",
    nextStep: "Watch this chapter for the next milestone or response update.",
    requiresPatientAction: false
  };
}

function getShipmentRecoverySummary(entry) {
  switch (entry.kind) {
    case "shipment_resolution":
      switch (entry.resolution) {
        case "tracking_restored":
          return {
            currentIssue: "Tracking visibility has been restored.",
            nextStep: "Watch for the next carrier scan or delivery confirmation.",
            requiresPatientAction: false
          };
        case "redelivery_scheduled":
          return {
            currentIssue: "A new delivery attempt has been scheduled.",
            nextStep: "Watch for the next out-for-delivery or delivered update.",
            requiresPatientAction: false
          };
        case "pickup_converted":
          return {
            currentIssue: "This delivery is being converted to pickup.",
            nextStep: "Watch for the pickup confirmation details.",
            requiresPatientAction: false
          };
        case "replacement_required":
          return {
            currentIssue: "The pharmacy team is arranging a replacement shipment.",
            nextStep: "The next replacement or new shipment update will appear here.",
            requiresPatientAction: false
          };
        case "returned_to_sender_confirmed":
          return {
            currentIssue: "The shipment is returning to the pharmacy.",
            nextStep: "Watch for the next replacement or reprocessing update.",
            requiresPatientAction: false
          };
        case "patient_action_required":
          return {
            currentIssue: "The carrier or pharmacy still needs one more confirmation from you.",
            nextStep: "Confirm the delivery instructions or contact the pharmacy team so the shipment can keep moving.",
            requiresPatientAction: true
          };
        default:
          return {
            currentIssue: "Delivery issue recovery in progress",
            nextStep: "Watch for the next carrier or delivery confirmation update.",
            requiresPatientAction: false
          };
      }
    case "carrier_outreach":
      return {
        currentIssue: `The pharmacy team is coordinating with the carrier by ${getPatientCarrierOutreachChannelLabel(entry.channel).toLowerCase()}.`,
        nextStep: "Watch for the next shipment recovery decision or carrier reply.",
        requiresPatientAction: false
      };
    default:
      return {
        currentIssue: "Delivery issue recovery in progress",
        nextStep: "Watch for the next carrier or delivery confirmation update.",
        requiresPatientAction: false
      };
  }
}

function getDeliverySummary(entry) {
  if (entry.kind !== "shipment_progress") {
    return {
      currentIssue: "Delivery tracking active",
      nextStep: "Watch for the next shipment scan or delivery confirmation.",
      requiresPatientAction: false
    };
  }

  switch (entry.shipmentProgress) {
    case "label_created":
      return {
        currentIssue: "A shipping label has been created.",
        nextStep: "Watch for the first in-transit carrier scan.",
        requiresPatientAction: false
      };
    case "in_transit":
      return {
        currentIssue: "The package is moving through the carrier network.",
        nextStep: "Watch for the next out-for-delivery scan.",
        requiresPatientAction: false
      };
    case "out_for_delivery":
      return {
        currentIssue: "The package is on the vehicle for delivery.",
        nextStep: "Watch for the final delivered confirmation.",
        requiresPatientAction: false
      };
    case "delivered":
      return {
        currentIssue: "Delivery was completed.",
        nextStep: "Reach out if you need any follow-up after delivery.",
        requiresPatientAction: false
      };
    default:
      return {
        currentIssue: "Delivery tracking active",
        nextStep: "Watch for the next shipment scan or delivery confirmation.",
        requiresPatientAction: false
      };
  }
}

function getPatientWorkflowStateCopy(input) {
  if (input.workflowState === "blocked") {
    return input.reason
      ? "Work on this prescription is temporarily paused until this issue is resolved."
      : "Work on this prescription is temporarily paused.";
  }

  if (input.workflowState === "paused") {
    return input.reason
      ? "This prescription is waiting on one more step before it can keep moving."
      : "This prescription is waiting on the next step.";
  }

  if (input.workflowState === "in_progress") {
    return "The pharmacy team is actively working on this prescription.";
  }

  return "The pharmacy team is tracking the next step for this prescription.";
}

const milestoneLabel = {
  received: "Received",
  under_review: "Pharmacist review",
  payment_pending: "Payment check",
  ready_for_fulfillment: "Ready to fill",
  shipped: "Shipped"
};

export function buildTimelineMeta(entry) {
  switch (entry.kind) {
    case "status":
      return patientStatusCopy[entry.status];
    case "workflow":
      return getPatientWorkflowStateCopy({
        workflowState: entry.workflowState,
        reason: entry.reason
      });
    case "shipment_progress":
      return `Shipment progress: ${getPatientShipmentProgressLabel(entry.shipmentProgress)}.`;
    case "carrier_outreach":
      return `The pharmacy team contacted the carrier by ${getPatientCarrierOutreachChannelLabel(entry.channel).toLowerCase()}.`;
    case "shipment_resolution":
      return `Latest recovery step: ${getPatientShipmentResolutionLabel(entry.resolution)}.`;
    case "refill_requested":
      return `Requested refill quantity: ${entry.quantity}.`;
    case "refill_reviewed":
      return `The refill request was reviewed by ${entry.reviewedBy}.`;
    case "patient_response":
      return entry.responseKind === "shipment_confirmation"
        ? "The pharmacy team received your delivery confirmation."
        : entry.responseKind === "payment_follow_up"
          ? "The pharmacy team received your payment update."
          : "The pharmacy team received your response.";
    case "patient_response_reminder":
      return `The pharmacy team sent reminder ${entry.reminderNumber}.`;
    case "patient_response_escalated":
      return entry.reminderCount > 0
        ? `The pharmacy team escalated follow-up after ${entry.reminderCount} reminder${entry.reminderCount === 1 ? "" : "s"}.`
        : "The pharmacy team escalated follow-up.";
  }
}

export function buildTimelineShortTitle(entry) {
  switch (entry.kind) {
    case "workflow":
      return entry.reason ? getPatientWorkflowUpdateTitle(entry.reason) : "Workflow update";
    case "shipment_resolution":
      return getPatientShipmentResolutionLabel(entry.resolution);
    case "carrier_outreach":
      return "Carrier contacted";
    case "shipment_progress":
      return getPatientShipmentProgressLabel(entry.shipmentProgress);
    case "refill_requested":
      return "Refill requested";
    case "refill_reviewed":
      return "Refill reviewed";
    case "patient_response":
      return entry.responseKind === "shipment_confirmation"
        ? "Delivery confirmation received"
        : entry.responseKind === "payment_follow_up"
          ? "Payment update received"
          : "Patient replied";
    case "patient_response_reminder":
      return `Reminder ${entry.reminderNumber} sent`;
    case "patient_response_escalated":
      return "Follow-up escalated";
    case "status":
      return entry.title;
  }
}

export function buildTimelineBadge(entry) {
  switch (entry.kind) {
    case "workflow":
      switch (entry.reason) {
        case "insurance_issue":
          return "Waiting on insurance";
        case "provider_question":
          return "Waiting on prescriber";
        case "patient_response":
          return "Patient reply needed";
        case "shipment_exception":
          return "Delivery issue";
        case "fulfillment_delay":
          return "Delivery planning";
        case "payment_outreach":
          return "Payment outreach";
        case "clinical_review":
          return "Clinical review";
        case "other":
          return "Workflow";
        default:
          return "Workflow";
      }
    case "shipment_resolution":
      return getPatientShipmentResolutionLabel(entry.resolution);
    case "carrier_outreach":
      return "Carrier contacted";
    case "shipment_progress":
      return `Delivery: ${getPatientShipmentProgressLabel(entry.shipmentProgress)}`;
    case "refill_requested":
      return "Refill requested";
    case "refill_reviewed":
      return "Refill reviewed";
    case "patient_response":
      return entry.responseKind === "shipment_confirmation"
        ? "Delivery confirmation"
        : entry.responseKind === "payment_follow_up"
          ? "Payment update"
          : "Patient reply";
    case "patient_response_reminder":
      return `Reminder ${entry.reminderNumber}`;
    case "patient_response_escalated":
      return "Escalated";
    case "status":
      return milestoneLabel[entry.status];
  }
}

export function getTimelineChapterId(entry) {
  switch (entry.kind) {
    case "refill_requested":
    case "refill_reviewed":
      return "refill";
    case "carrier_outreach":
    case "shipment_resolution":
      return "shipment_recovery";
    case "shipment_progress":
      return "delivery";
    case "status":
    case "workflow":
    case "patient_response":
    case "patient_response_reminder":
    case "patient_response_escalated":
      return "progress";
  }
}

export function buildTimelineChapters(statusView) {
  const groupedEntries = {
    progress: [],
    refill: [],
    shipment_recovery: [],
    delivery: []
  };

  for (const entry of [...statusView.timeline].sort((left, right) => Date.parse(right.occurredAt) - Date.parse(left.occurredAt))) {
    groupedEntries[getTimelineChapterId(entry)].push(entry);
  }

  const { prescription } = statusView;

  const chapters = [
    {
      id: "progress",
      title: "Progress updates",
      description: "Major status changes, workflow pauses, and any patient replies.",
      entries: groupedEntries.progress
    },
    {
      id: "refill",
      title: "Refill activity",
      description: "Refill requests and pharmacy review steps.",
      entries: groupedEntries.refill,
      highlighted: prescription.refillRequestStatus === "requested"
    },
    {
      id: "shipment_recovery",
      title: "Shipment recovery",
      description: "Carrier follow-up and recovery work for delivery exceptions.",
      entries: groupedEntries.shipment_recovery,
      highlighted: prescription.workflowStateReason === "shipment_exception"
    },
    {
      id: "delivery",
      title: "Delivery chapter",
      description: "Shipment movement after the prescription leaves the pharmacy.",
      entries: groupedEntries.delivery
    }
  ];

  return chapters.filter((chapter) => chapter.entries.length > 0);
}

function formatTimelineSummaryDate(value, formatDateTime) {
  return typeof formatDateTime === "function" ? formatDateTime(value) : value;
}

export function buildTimelineChapterSummary(chapter, prescription, formatDateTime) {
  const latestEntry = chapter.entries[0];

  if (!latestEntry) {
    return null;
  }

  const formattedOccurredAt = formatTimelineSummaryDate(latestEntry.occurredAt, formatDateTime);

  switch (chapter.id) {
    case "progress": {
      const progressSummary = getProgressSummaryForEntry(latestEntry, prescription);

      return {
        currentIssue: progressSummary.currentIssue,
        latestAction: `${buildTimelineShortTitle(latestEntry)} on ${formattedOccurredAt}.`,
        nextStep:
          (
            (latestEntry.kind === "workflow" &&
              latestEntry.reason &&
              (latestEntry.reason === "patient_response" || latestEntry.reason === "payment_outreach")) ||
            latestEntry.kind === "patient_response_reminder" ||
            latestEntry.kind === "patient_response_escalated"
          ) &&
          prescription
            ? getPatientActionAsk(prescription, progressSummary.nextStep)
            : progressSummary.nextStep,
        requiresPatientAction: progressSummary.requiresPatientAction
      };
    }
    case "refill":
      return {
        currentIssue:
          latestEntry.kind === "refill_requested"
            ? "Refill waiting for pharmacy review"
            : "Refill request reviewed",
        latestAction: `${buildTimelineShortTitle(latestEntry)} on ${formattedOccurredAt}.`,
        nextStep:
          latestEntry.kind === "refill_requested"
            ? "The pharmacy team still needs to review the refill request."
            : "Watch for the refill to move into the next prescription stage.",
        requiresPatientAction: false
      };
    case "shipment_recovery": {
      const shipmentRecoverySummary = getShipmentRecoverySummary(latestEntry);

      return {
        currentIssue: shipmentRecoverySummary.currentIssue,
        latestAction: `${buildTimelineShortTitle(latestEntry)} on ${formattedOccurredAt}.`,
        nextStep:
          latestEntry.kind === "shipment_resolution" &&
          latestEntry.resolution === "patient_action_required" &&
          prescription
            ? getPatientActionAsk(prescription, shipmentRecoverySummary.nextStep)
            : shipmentRecoverySummary.nextStep,
        requiresPatientAction: shipmentRecoverySummary.requiresPatientAction
      };
    }
    case "delivery": {
      const deliverySummary = getDeliverySummary(latestEntry);

      return {
        currentIssue: deliverySummary.currentIssue,
        latestAction: `${buildTimelineShortTitle(latestEntry)} on ${formattedOccurredAt}.`,
        nextStep: deliverySummary.nextStep,
        requiresPatientAction: deliverySummary.requiresPatientAction
      };
    }
    default:
      return null;
  }
}

export function buildTimelineHighlights(chapters, formatDateTime) {
  const highlights = [];

  for (const chapter of chapters) {
    const latestEntry = chapter.entries[0];

    if (!latestEntry) {
      continue;
    }

    highlights.push({
      id: `${chapter.id}-${latestEntry.kind}-${latestEntry.occurredAt}`,
      eyebrow: chapter.title,
      badge: buildTimelineBadge(latestEntry),
      title: buildTimelineShortTitle(latestEntry),
      detail: latestEntry.description,
      meta: `${formatDateTime(latestEntry.occurredAt)} | ${buildTimelineMeta(latestEntry)}`,
      highlighted: chapter.highlighted
    });
  }

  return highlights;
}

export function buildPriorityTimelineFocus(chapters, prescription, formatDateTime) {
  const priorityOrder = ["shipment_recovery", "refill", "progress", "delivery"];

  for (const chapterId of priorityOrder) {
    const chapter = chapters.find((candidate) => candidate.id === chapterId);

    if (!chapter) {
      continue;
    }

    const summary = buildTimelineChapterSummary(chapter, prescription, formatDateTime);
    const latestEntry = chapter.entries[0];

    if (!summary || !latestEntry) {
      continue;
    }

    return {
      chapterId: chapter.id,
      chapterTitle: chapter.title,
      badge: buildTimelineBadge(latestEntry),
      currentIssue: summary.currentIssue,
      latestAction: summary.latestAction,
      nextStep: summary.nextStep,
      requiresPatientAction: summary.requiresPatientAction
    };
  }

  return null;
}

export function isTimelineChapterId(value) {
  return value === "progress" || value === "refill" || value === "shipment_recovery" || value === "delivery";
}

export function buildStatusPageHref(input) {
  const params = new URLSearchParams();

  if (input.prescriptionId) {
    params.set("prescriptionId", input.prescriptionId);
  }

  if (input.patientName) {
    params.set("patientName", input.patientName);
  }

  if (input.medicationName) {
    params.set("medicationName", input.medicationName);
  }

  if (input.submitted) {
    params.set("submitted", "1");
  }

  if (input.updated) {
    params.set("updated", "1");
  }

  if (input.action) {
    params.set("action", input.action);
  }

  if (input.errorAction) {
    params.set("errorAction", input.errorAction);
  }

  if (input.error) {
    params.set("error", input.error);
  }

  if (input.responseKind) {
    params.set("responseKind", input.responseKind);
  }

  if (input.timelineChapter) {
    params.set("timelineChapter", input.timelineChapter);
  }

  const query = params.toString();
  return query ? `/status?${query}` : "/status";
}

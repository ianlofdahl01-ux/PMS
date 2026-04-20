import {
  getPatientStatusLabel,
  getPatientWorkflowReasonLabel
} from "../../../../../packages/shared-contracts/src/patient-status";
import type {
  PrescriberIssueSubtype,
  PrescriberOutreachChannel,
  PrescriberResolution,
  ProviderPrescriptionStatusView,
  ProviderPrescriptionTimelineEntry
} from "../../../../../packages/shared-contracts/src";
import { submitProviderUpdate } from "./actions";

const apiBaseUrl = (process.env.API_BASE_URL ?? "http://localhost:4000").trim();

type ProviderStatusPageProps = {
  searchParams?: Promise<{
    token?: string;
    updated?: string;
    error?: string;
  }>;
};

const providerResolutionLabel: Record<PrescriberResolution, string> = {
  clarification_received: "Clarification received",
  change_approved: "Change approved",
  refill_approved: "Refill approved",
  prescriber_denied: "Prescriber denied",
  patient_action_required: "Patient action required"
};

const outreachChannelLabel: Record<PrescriberOutreachChannel, string> = {
  phone: "Phone",
  fax: "Fax",
  ehr: "EHR",
  email: "Email",
  other: "Other"
};

function formatLabel(value: string) {
  return value
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function getIssueSubtypeLabel(value?: PrescriberIssueSubtype) {
  return value ? formatLabel(value) : null;
}

function formatDateTime(value?: string) {
  return value ? new Date(value).toLocaleString() : null;
}

function buildProviderNextStepSummary(statusView: ProviderPrescriptionStatusView) {
  if (statusView.prescription.workflowStateReason) {
    if (statusView.prescription.workflowStateReason === "provider_question") {
      return "The pharmacy team is still waiting on one more prescriber-side detail before this prescription can continue.";
    }

    return `The pharmacy team is now working through ${getPatientWorkflowReasonLabel(
      statusView.prescription.workflowStateReason
    ).toLowerCase()} before the prescription can keep moving.`;
  }

  switch (statusView.prescription.status) {
    case "received":
    case "under_review":
      return "The pharmacy team can continue pharmacist review and move this prescription toward the next operational step.";
    case "payment_pending":
      return "The prescription is moving into payment or coverage confirmation.";
    case "ready_for_fulfillment":
      return "The prescription is ready to move into fulfillment preparation.";
    case "shipped":
      return "The prescription has already moved through fulfillment and shipment.";
  }
}

function buildProviderActionGuidance(statusView: ProviderPrescriptionStatusView) {
  if (statusView.prescription.workflowStateReason === "provider_question") {
    return {
      title: "Reply requested",
      detail: "The pharmacy team is currently waiting on a prescriber-side update before this prescription can continue.",
      buttonLabel: "Send provider update",
      placeholder:
        "Example: Confirmed to start at 10 mg nightly and ok to dispense the first 90-day fill."
    };
  }

  return {
    title: "Optional addendum",
    detail: "No new provider action is required right now, but you can still send additional clarification if something changed.",
    buttonLabel: "Send optional update",
    placeholder: "Example: Additional note from the prescriber office about the treatment plan or dispense timing."
  };
}

function buildProviderReplyReviewSummary(
  response: Extract<ProviderPrescriptionTimelineEntry, { kind: "provider_response" }>,
  timeline: ProviderPrescriptionTimelineEntry[]
) {
  const matchingResolution = timeline.find(
    (entry): entry is Extract<ProviderPrescriptionTimelineEntry, { kind: "provider_resolution" }> =>
      entry.kind === "provider_resolution" && Date.parse(entry.occurredAt) >= Date.parse(response.occurredAt)
  );

  if (!matchingResolution) {
    return null;
  }

  return `Reviewed on ${formatDateTime(matchingResolution.occurredAt)} by ${matchingResolution.resolvedBy} | ${providerResolutionLabel[matchingResolution.resolution]}`;
}

function getLatestProviderReplyReview(timeline: ProviderPrescriptionTimelineEntry[]) {
  const latestResponse = [...timeline]
    .reverse()
    .find((entry): entry is Extract<ProviderPrescriptionTimelineEntry, { kind: "provider_response" }> => entry.kind === "provider_response");

  if (!latestResponse) {
    return null;
  }

  const summary = buildProviderReplyReviewSummary(latestResponse, timeline);

  if (!summary) {
    return null;
  }

  return {
    response: latestResponse,
    summary
  };
}

function buildTimelineEntryCopy(entry: ProviderPrescriptionTimelineEntry) {
  switch (entry.kind) {
    case "provider_received":
      return {
        title: "Prescription received",
        detail: `Received through ${formatLabel(entry.sourceChannel)}${entry.sourceLabel ? ` from ${entry.sourceLabel}` : ""}.`,
        meta: entry.externalReferenceId ? `Reference: ${entry.externalReferenceId}` : null
      };
    case "provider_response":
      return {
        title: "Provider update sent",
        detail: entry.message,
        meta: `Channel: ${formatLabel(entry.responseChannel)} | Sent by ${entry.recipientAddress}`
      };
    case "status":
      return {
        title: getPatientStatusLabel(entry.status),
        detail: `Prescription moved to ${getPatientStatusLabel(entry.status).toLowerCase()}.`,
        meta: entry.note ? `Pharmacy note: ${entry.note}` : null
      };
    case "provider_question":
      return {
        title: "Provider follow-up requested",
        detail: entry.note ?? "The pharmacy team requested clarification from the prescriber.",
        meta: [
          entry.workflowState !== "pending" ? `Workflow: ${formatLabel(entry.workflowState)}` : null,
          getIssueSubtypeLabel(entry.issueSubtype),
          `Updated by ${entry.updatedBy}`
        ]
          .filter(Boolean)
          .join(" | ")
      };
    case "provider_outreach":
      return {
        title: "Outreach attempt logged",
        detail: entry.note,
        meta: [
          `Channel: ${outreachChannelLabel[entry.channel]}`,
          getIssueSubtypeLabel(entry.issueSubtype),
          `Logged by ${entry.attemptedBy}`
        ]
          .filter(Boolean)
          .join(" | ")
      };
    case "provider_resolution":
      return {
        title: providerResolutionLabel[entry.resolution],
        detail: entry.note ?? "The pharmacy team recorded a prescriber-side resolution update.",
        meta: [
          entry.channel ? `Channel: ${outreachChannelLabel[entry.channel]}` : null,
          getIssueSubtypeLabel(entry.issueSubtype),
          `Resolved by ${entry.resolvedBy}`
        ]
          .filter(Boolean)
          .join(" | ")
      };
  }
}

async function loadProviderStatus(token: string): Promise<{
  statusView: ProviderPrescriptionStatusView | null;
  error: string | null;
}> {
  const response = await fetch(`${apiBaseUrl}/provider-prescriptions/lookup`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ token }),
    cache: "no-store"
  });

  if (!response.ok) {
    try {
      const payload = (await response.json()) as { error?: string };
      return {
        statusView: null,
        error: payload.error ?? "This provider status link could not be opened."
      };
    } catch {
      return {
        statusView: null,
        error: "This provider status link could not be opened."
      };
    }
  }

  return {
    statusView: (await response.json()) as ProviderPrescriptionStatusView,
    error: null
  };
}

export default async function ProviderStatusPage({ searchParams }: ProviderStatusPageProps) {
  const resolvedSearchParams = await searchParams;
  const token = resolvedSearchParams?.token?.trim();
  const updated = resolvedSearchParams?.updated === "1";
  const inlineError = resolvedSearchParams?.error;
  const { statusView, error } = token
    ? await loadProviderStatus(token)
    : { statusView: null, error: "Open this page from the secure link in the provider email." };
  const latestEntry = statusView?.timeline[statusView.timeline.length - 1];
  const latestEntryCopy = latestEntry ? buildTimelineEntryCopy(latestEntry) : null;
  const latestProviderReplyReview = statusView ? getLatestProviderReplyReview(statusView.timeline) : null;
  const nextStepSummary = statusView ? buildProviderNextStepSummary(statusView) : null;
  const actionGuidance = statusView ? buildProviderActionGuidance(statusView) : null;

  return (
    <main className="shell statusShell">
      <section className="panel statusPanel">
        <p className="eyebrow">Provider Status</p>
        <h1>Prescription coordination updates</h1>
        <p className="lede statusLede">
          Review the current prescription stage and the latest provider-facing coordination notes from the pharmacy
          team.
        </p>
        {updated ? <p className="successCopy">Your update was sent to the pharmacy team.</p> : null}
        {inlineError ? <p className="errorCopy">{inlineError}</p> : null}
        {error ? <p className="errorCopy">{error}</p> : null}
        {statusView ? (
          <div className="timeline statusGrid">
            <article className="timelineItem statusHeroCard">
              <h2>Current summary</h2>
              <p>
                {statusView.prescription.medicationName} is currently{" "}
                {getPatientStatusLabel(statusView.prescription.status).toLowerCase()}.
              </p>
              <p>
                Prescription ID: {statusView.prescription.id}
                {statusView.provider.practiceName ? ` | Practice: ${statusView.provider.practiceName}` : ""}
              </p>
              {statusView.prescription.workflowStateReason ? (
                <p>
                  Coordination reason: {getPatientWorkflowReasonLabel(statusView.prescription.workflowStateReason)}
                </p>
              ) : null}
              {nextStepSummary ? <p>Next step: {nextStepSummary}</p> : null}
            </article>
            <article className="timelineItem statusSpotlightCard unreadAlertItem">
              <h2>Latest provider-facing update</h2>
              <p>{latestEntryCopy?.title ?? "No updates yet"}</p>
              <p>{latestEntryCopy?.detail ?? "Provider-facing coordination notes will appear here."}</p>
              {latestEntryCopy?.meta ? <p>{latestEntryCopy.meta}</p> : null}
            </article>
            <article className="timelineItem statusSupportCard">
              <h2>Reply review</h2>
              {latestProviderReplyReview ? (
                <>
                  <p>Your latest secure update has been reviewed by the pharmacy team.</p>
                  <p>{latestProviderReplyReview.summary}</p>
                  <p>Last reply: {latestProviderReplyReview.response.message}</p>
                </>
              ) : (
                <>
                  <p>No pharmacy review has been recorded after your latest secure update yet.</p>
                  <p>Once the team reviews your reply, that confirmation will appear here.</p>
                </>
              )}
            </article>
            <article className="timelineItem statusSupportCard">
              <h2>What happens next</h2>
              <p>{nextStepSummary ?? "The pharmacy team will post the next coordination update here."}</p>
              <p>
                If the prescription state changes again, the updated next step will appear here and in the provider
                timeline below.
              </p>
            </article>
            <article className="timelineItem statusSupportCard">
              <h2>Source details</h2>
              <p>
                Contact: {statusView.provider.prescriberName ?? "Provider"} | {statusView.provider.recipientAddress}
              </p>
              <p>
                Received: {formatDateTime(statusView.prescription.sourceMetadata?.receivedAt) ?? "Not recorded"}
              </p>
              {statusView.prescription.sourceMetadata?.sourceLabel ? (
                <p>Source label: {statusView.prescription.sourceMetadata.sourceLabel}</p>
              ) : null}
              {statusView.prescription.sourceMetadata?.externalReferenceId ? (
                <p>External reference: {statusView.prescription.sourceMetadata.externalReferenceId}</p>
              ) : null}
            </article>
            <article className="timelineItem statusSupportCard">
              <h2>{actionGuidance?.title ?? "Send an update"}</h2>
              <p>
                {actionGuidance?.detail ??
                  "Use this secure link to send clarification or context back to the pharmacy team without relying on inbox-only follow-up."}
              </p>
              <form action={submitProviderUpdate} className="form">
                <input type="hidden" name="token" value={token ?? ""} />
                <label>
                  Provider update
                  <textarea
                    name="message"
                    rows={4}
                    placeholder={actionGuidance?.placeholder ?? "Share the latest provider context with the pharmacy team."}
                  />
                </label>
                <button type="submit">{actionGuidance?.buttonLabel ?? "Send update"}</button>
              </form>
            </article>
            <article className="timelineItem statusDetailCard">
              <h2>Link access</h2>
              <p>Secure link for {statusView.provider.recipientAddress}</p>
              <p>Expires {formatDateTime(statusView.provider.expiresAt)}</p>
            </article>
            <article className="timelineItem statusWideCard">
              <h2>Provider timeline</h2>
              <p>Most recent updates appear last so the current coordination state is easy to follow.</p>
              <div className="timeline">
                {statusView.timeline.map((entry, index) => {
                  const copy = buildTimelineEntryCopy(entry);
                  const reviewSummary =
                    entry.kind === "provider_response" ? buildProviderReplyReviewSummary(entry, statusView.timeline) : null;

                  return (
                    <article className="timelineItem" key={`${entry.kind}-${entry.occurredAt}-${index}`}>
                      <p className="eyebrow">{formatDateTime(entry.occurredAt)}</p>
                      <h2>{copy.title}</h2>
                      <p>{copy.detail}</p>
                      {copy.meta ? <p>{copy.meta}</p> : null}
                      {reviewSummary ? <p>Pharmacy review: {reviewSummary}</p> : null}
                    </article>
                  );
                })}
              </div>
            </article>
          </div>
        ) : null}
      </section>
    </main>
  );
}

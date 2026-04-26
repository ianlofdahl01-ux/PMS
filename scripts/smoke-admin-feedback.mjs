import assert from "node:assert/strict";

const apiBaseUrl = process.env.API_BASE_URL ?? "http://localhost:4000";
const webBaseUrl = process.env.WEB_BASE_URL ?? "http://localhost:3000";
const username = process.env.PHARMACIST_USERNAME ?? "pharmacist";
const password = process.env.PHARMACIST_PASSWORD ?? "changeme";
const sessionCookieName = "pharmacy_pharmacist_session";
const retryableErrorCodes = new Set(["ECONNRESET", "ECONNREFUSED", "ETIMEDOUT"]);
const retryableStatusCodes = new Set([500, 502, 503, 504]);

function isRetryableFetchError(error) {
  const code = error?.cause?.code ?? error?.code;

  return error instanceof TypeError && Boolean(code) && retryableErrorCodes.has(code);
}

async function fetchWithRetry(url, init, attempts = 3) {
  let lastError;
  let lastResponse;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetch(url, init);

      if (!retryableStatusCodes.has(response.status) || attempt === attempts) {
        return response;
      }

      lastResponse = response;
    } catch (error) {
      lastError = error;

      if (!isRetryableFetchError(error) || attempt === attempts) {
        throw error;
      }
    }

    await new Promise((resolve) => setTimeout(resolve, Math.min(3000, attempt * 500)));
  }

  if (lastResponse) {
    return lastResponse;
  }

  throw lastError;
}

async function fetchWithWebRetry(url, init) {
  return fetchWithRetry(url, init, 12);
}

async function fetchWithApiRetry(url, init) {
  return fetchWithRetry(url, init, 6);
}

async function fetchText(url, init) {
  const response = await fetchWithWebRetry(url, init);
  const text = await response.text();

  if (!response.ok) {
    throw new Error(`Request failed for ${url}: ${response.status} ${text}`);
  }

  return text;
}

async function login() {
  const response = await fetchWithApiRetry(`${apiBaseUrl}/auth/login`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ username, password })
  });

  const payload = await response.json();

  if (!response.ok || !payload?.token) {
    throw new Error(`Unable to log in for smoke test: ${response.status} ${JSON.stringify(payload)}`);
  }

  return payload.token;
}

async function getAdminHtml(token, query = "") {
  return fetchText(`${webBaseUrl}/admin${query}`, {
    headers: {
      Cookie: `${sessionCookieName}=${token}`
    }
  });
}

async function waitForAdminReady(token, attempts = 20) {
  let lastDetail = "admin page was not ready";

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetch(`${webBaseUrl}/admin`, {
        headers: {
          Cookie: `${sessionCookieName}=${token}`
        }
      });

      if (response.ok) {
        return;
      }

      lastDetail = `${response.status} ${await response.text()}`;
    } catch (error) {
      lastDetail = error instanceof Error ? error.message : String(error);
    }

    await new Promise((resolve) => setTimeout(resolve, Math.min(3000, attempt * 500)));
  }

  throw new Error(`Admin page did not become ready: ${lastDetail}`);
}

function getInviteActionId(html) {
  const match = html.match(
    /<form class="form" action="" encType="multipart\/form-data" method="POST"><input type="hidden" name="(?<id>\$ACTION_ID_[^"]+)"\/><label>Username/
  );

  if (!match?.groups?.id) {
    throw new Error("Unable to find the admin invite form action id.");
  }

  return match.groups.id;
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function getForms(html) {
  return Array.from(
    html.matchAll(/<form class="queueForm" action="" encType="multipart\/form-data" method="POST">[\s\S]*?<\/form>/g),
    (match) => match[0]
  );
}

function assertRenderedTimelineEntry(html, note, label) {
  const noteIndex = html.indexOf(note);

  assert.notEqual(noteIndex, -1, `Expected to find rendered note "${note}".`);

  const snippet = html.slice(Math.max(0, noteIndex - 300), noteIndex + note.length + 100);

  assert.match(snippet, new RegExp(escapeRegExp(label)));
}

function getPasswordResetFormDetails(html, username) {
  const match = html.match(
    new RegExp(
      `<form class="queueForm" action="" encType="multipart/form-data" method="POST"><input type="hidden" name="(?<id>\\$ACTION_ID_[^"]+)"\\/><input type="hidden" name="userId" value="(?<userId>[^"]+)"\\/><input type="hidden" name="username" value="[^"]+"\\/><button type="submit">Generate reset link<\\/button><\\/form>`
    )
  );

  if (!match?.groups?.id || !match?.groups?.userId) {
    throw new Error(`Unable to find the password reset form for ${username}.`);
  }

  return {
    actionId: match.groups.id,
    userId: match.groups.userId
  };
}

function getFirstReassignFormDetails(html) {
  const match = html.match(
    /<form class="queueForm" action="" encType="multipart\/form-data" method="POST"><input type="hidden" name="(?<id>\$ACTION_ID_[^"]+)"\/><input type="hidden" name="prescriptionId" value="(?<prescriptionId>[^"]+)"\/><label>Reassign owner<select name="assignedPharmacistUsername">(?<options>[\s\S]*?)<\/select><\/label><label>Handoff note<textarea name="note"/
  );

  if (!match?.groups?.id || !match?.groups?.prescriptionId || !match?.groups?.options) {
    throw new Error("Unable to find the first control-tower reassign form.");
  }

  const optionMatches = Array.from(
    match.groups.options.matchAll(/<option value="(?<value>[^"]*)"(?<selected>\sselected="")?>/g)
  );
  const options = optionMatches.map((option) => ({
    value: option.groups?.value ?? "",
    selected: Boolean(option.groups?.selected)
  }));
  const currentOwner = options.find((option) => option.selected)?.value ?? "";
  const alternateOwner =
    options.find((option) => option.value && option.value !== currentOwner)?.value ?? "";

  if (!alternateOwner) {
    throw new Error("Unable to find an alternate pharmacist owner for the control-tower smoke test.");
  }

  return {
    actionId: match.groups.id,
    prescriptionId: match.groups.prescriptionId,
    currentOwner,
    alternateOwner
  };
}

function getFirstWorkflowFormDetails(html) {
  const match = html.match(
    /<form class="queueForm" action="" encType="multipart\/form-data" method="POST"><input type="hidden" name="(?<id>\$ACTION_ID_[^"]+)"\/><input type="hidden" name="prescriptionId" value="(?<prescriptionId>[^"]+)"\/><label>Workflow state<select name="workflowState">(?<options>[\s\S]*?)<\/select><\/label><label>Workflow reason<select name="reason">/
  );

  if (!match?.groups?.id || !match?.groups?.prescriptionId || !match?.groups?.options) {
    throw new Error("Unable to find the first control-tower workflow form.");
  }

  const optionMatches = Array.from(
    match.groups.options.matchAll(/<option value="(?<value>[^"]+)"(?<selected>\sselected="")?>/g)
  );
  const options = optionMatches.map((option) => ({
    value: option.groups?.value ?? "",
    selected: Boolean(option.groups?.selected)
  }));
  const currentWorkflowState = options.find((option) => option.selected)?.value ?? "";
  const alternateWorkflowState =
    options.find((option) => option.value && option.value !== currentWorkflowState && option.value !== "blocked")
      ?.value ?? "";

  if (!alternateWorkflowState) {
    throw new Error("Unable to find an alternate workflow state for the control-tower smoke test.");
  }

  return {
    actionId: match.groups.id,
    prescriptionId: match.groups.prescriptionId,
    currentWorkflowState,
    alternateWorkflowState
  };
}

function getFirstPayerOutreachFormDetails(html) {
  const match = html.match(
    /<form class="queueForm" action="" encType="multipart\/form-data" method="POST"><input type="hidden" name="(?<id>\$ACTION_ID_[^"]+)"\/><input type="hidden" name="prescriptionId" value="(?<prescriptionId>[^"]+)"\/><label>Insurance subtype<select name="insuranceIssueSubtype"[\s\S]*?<\/select><\/label><label>Payer channel<select name="channel"[^>]*>(?<options>[\s\S]*?)<\/select><\/label><label>Payer note<textarea name="note"/
  );

  if (!match?.groups?.id || !match?.groups?.prescriptionId || !match?.groups?.options) {
    throw new Error("Unable to find the first payer outreach form.");
  }

  const optionMatches = Array.from(
    match.groups.options.matchAll(/<option value="(?<value>[^"]+)"(?<selected>\sselected="")?>/g)
  );
  const options = optionMatches.map((option) => ({
    value: option.groups?.value ?? "",
    selected: Boolean(option.groups?.selected)
  }));
  const defaultChannel = options.find((option) => option.selected)?.value ?? options[0]?.value ?? "phone";

  return {
    actionId: match.groups.id,
    prescriptionId: match.groups.prescriptionId,
    defaultChannel
  };
}

function getFirstCarrierOutreachFormDetails(html) {
  const match = html.match(
    /<form class="queueForm" action="" encType="multipart\/form-data" method="POST"><input type="hidden" name="(?<id>\$ACTION_ID_[^"]+)"\/><input type="hidden" name="prescriptionId" value="(?<prescriptionId>[^"]+)"\/><label>Shipment subtype<select name="shipmentIssueSubtype"[\s\S]*?<\/select><\/label><label>Carrier channel<select name="channel"[^>]*>(?<options>[\s\S]*?)<\/select><\/label><label>Carrier note<textarea name="note"/
  );

  if (!match?.groups?.id || !match?.groups?.prescriptionId || !match?.groups?.options) {
    throw new Error("Unable to find the first carrier outreach form.");
  }

  const optionMatches = Array.from(
    match.groups.options.matchAll(/<option value="(?<value>[^"]+)"(?<selected>\sselected="")?>/g)
  );
  const options = optionMatches.map((option) => ({
    value: option.groups?.value ?? "",
    selected: Boolean(option.groups?.selected)
  }));
  const defaultChannel = options.find((option) => option.selected)?.value ?? options[0]?.value ?? "carrier_portal";

  return {
    actionId: match.groups.id,
    prescriptionId: match.groups.prescriptionId,
    defaultChannel
  };
}

function getFirstInsuranceResolutionFormDetails(html) {
  const form = getForms(html).find(
    (entry) => entry.includes("Coverage outcome") && entry.includes("Save coverage outcome")
  );

  if (!form) {
    throw new Error("Unable to find the first insurance resolution form.");
  }

  const actionId = form.match(/name="(?<id>\$ACTION_ID_[^"]+)"/)?.groups?.id;
  const prescriptionId = form.match(/name="prescriptionId" value="(?<prescriptionId>[^"]+)"/)?.groups?.prescriptionId;
  const resolutionOptions = form.match(/<label>Coverage outcome<select name="resolution">(?<options>[\s\S]*?)<\/select><\/label>/)?.groups?.options;
  const channelOptions = form.match(/<label>Resolution channel<select name="channel"[^>]*>(?<options>[\s\S]*?)<\/select><\/label>/)?.groups?.options;

  if (!actionId || !prescriptionId || !resolutionOptions || !channelOptions) {
    throw new Error("Unable to parse the insurance resolution form.");
  }

  const resolutionMatches = Array.from(
    resolutionOptions.matchAll(/<option value="(?<value>[^"]+)"(?<selected>\sselected="")?>/g)
  );
  const channelMatches = Array.from(
    channelOptions.matchAll(/<option value="(?<value>[^"]+)"(?<selected>\sselected="")?>/g)
  );

  return {
    actionId,
    prescriptionId,
    defaultResolution:
      resolutionMatches.find((option) => option.groups?.selected)?.groups?.value ??
      resolutionMatches[0]?.groups?.value ??
      "approved_by_payer",
    defaultChannel:
      channelMatches.find((option) => option.groups?.selected)?.groups?.value ??
      channelMatches[0]?.groups?.value ??
      "portal"
  };
}

function getFirstShipmentResolutionFormDetails(html) {
  const form = getForms(html).find(
    (entry) => entry.includes("Shipment outcome") && entry.includes("Save shipment outcome")
  );

  if (!form) {
    throw new Error("Unable to find the first shipment resolution form.");
  }

  const actionId = form.match(/name="(?<id>\$ACTION_ID_[^"]+)"/)?.groups?.id;
  const prescriptionId = form.match(/name="prescriptionId" value="(?<prescriptionId>[^"]+)"/)?.groups?.prescriptionId;
  const resolutionOptions = form.match(/<label>Shipment outcome<select name="resolution">(?<options>[\s\S]*?)<\/select><\/label>/)?.groups?.options;
  const channelOptions = form.match(/<label>Resolution channel<select name="channel"[^>]*>(?<options>[\s\S]*?)<\/select><\/label>/)?.groups?.options;

  if (!actionId || !prescriptionId || !resolutionOptions || !channelOptions) {
    throw new Error("Unable to parse the shipment resolution form.");
  }

  const resolutionMatches = Array.from(
    resolutionOptions.matchAll(/<option value="(?<value>[^"]+)"(?<selected>\sselected="")?>/g)
  );
  const channelMatches = Array.from(
    channelOptions.matchAll(/<option value="(?<value>[^"]+)"(?<selected>\sselected="")?>/g)
  );

  return {
    actionId,
    prescriptionId,
    defaultResolution:
      resolutionMatches.find((option) => option.groups?.selected)?.groups?.value ??
      resolutionMatches[0]?.groups?.value ??
      "tracking_restored",
    defaultChannel:
      channelMatches.find((option) => option.groups?.selected)?.groups?.value ??
      channelMatches[0]?.groups?.value ??
      "carrier_portal"
  };
}

function getFirstPrescriberOutreachFormDetails(html) {
  const match = html.match(
    /<form class="queueForm" action="" encType="multipart\/form-data" method="POST"><input type="hidden" name="(?<id>\$ACTION_ID_[^"]+)"\/><input type="hidden" name="prescriptionId" value="(?<prescriptionId>[^"]+)"\/><label>Prescriber subtype<select name="prescriberIssueSubtype"[\s\S]*?<\/select><\/label><label>Prescriber channel<select name="channel"[^>]*>(?<options>[\s\S]*?)<\/select><\/label><label>Prescriber note<textarea name="note"/
  );

  if (!match?.groups?.id || !match?.groups?.prescriptionId || !match?.groups?.options) {
    throw new Error("Unable to find the first prescriber outreach form.");
  }

  const optionMatches = Array.from(
    match.groups.options.matchAll(/<option value="(?<value>[^"]+)"(?<selected>\sselected="")?>/g)
  );
  const options = optionMatches.map((option) => ({
    value: option.groups?.value ?? "",
    selected: Boolean(option.groups?.selected)
  }));
  const defaultChannel = options.find((option) => option.selected)?.value ?? options[0]?.value ?? "fax";

  return {
    actionId: match.groups.id,
    prescriptionId: match.groups.prescriptionId,
    defaultChannel
  };
}

function getFirstSupplierOutreachFormDetails(html) {
  const match = html.match(
    /<form class="queueForm" action="" encType="multipart\/form-data" method="POST"><input type="hidden" name="(?<id>\$ACTION_ID_[^"]+)"\/><input type="hidden" name="prescriptionId" value="(?<prescriptionId>[^"]+)"\/><label>Inventory subtype<select name="inventoryIssueSubtype"[\s\S]*?<\/select><\/label><label>Supplier channel<select name="channel"[^>]*>(?<options>[\s\S]*?)<\/select><\/label><label>Supplier note<textarea name="note"/
  );

  if (!match?.groups?.id || !match?.groups?.prescriptionId || !match?.groups?.options) {
    throw new Error("Unable to find the first supplier outreach form.");
  }

  const optionMatches = Array.from(
    match.groups.options.matchAll(/<option value="(?<value>[^"]+)"(?<selected>\sselected="")?>/g)
  );
  const options = optionMatches.map((option) => ({
    value: option.groups?.value ?? "",
    selected: Boolean(option.groups?.selected)
  }));
  const defaultChannel = options.find((option) => option.selected)?.value ?? options[0]?.value ?? "portal";

  return {
    actionId: match.groups.id,
    prescriptionId: match.groups.prescriptionId,
    defaultChannel
  };
}

function getFirstSchedulingOutreachFormDetails(html) {
  const match = html.match(
    /<form class="queueForm" action="" encType="multipart\/form-data" method="POST"><input type="hidden" name="(?<id>\$ACTION_ID_[^"]+)"\/><input type="hidden" name="prescriptionId" value="(?<prescriptionId>[^"]+)"\/><label>Scheduling subtype<select name="schedulingFulfillmentIssueSubtype"[\s\S]*?<\/select><\/label><label>Outreach channel<select name="channel"[^>]*>(?<options>[\s\S]*?)<\/select><\/label><label>Scheduling note<textarea name="note"/
  );

  if (!match?.groups?.id || !match?.groups?.prescriptionId || !match?.groups?.options) {
    throw new Error("Unable to find the first scheduling outreach form.");
  }

  const optionMatches = Array.from(
    match.groups.options.matchAll(/<option value="(?<value>[^"]+)"(?<selected>\sselected="")?>/g)
  );
  const options = optionMatches.map((option) => ({
    value: option.groups?.value ?? "",
    selected: Boolean(option.groups?.selected)
  }));
  const defaultChannel = options.find((option) => option.selected)?.value ?? options[0]?.value ?? "courier";

  return {
    actionId: match.groups.id,
    prescriptionId: match.groups.prescriptionId,
    defaultChannel
  };
}

async function getUserIdByUsername(token, username) {
  const response = await fetchWithApiRetry(`${apiBaseUrl}/users`, {
    headers: {
      Authorization: `Bearer ${token}`
    }
  });

  const payload = await response.json();

  if (!response.ok || !Array.isArray(payload)) {
    throw new Error(`Unable to load users for ${username}: ${response.status} ${JSON.stringify(payload)}`);
  }

  const user = payload.find((entry) => entry?.username === username);

  if (!user?.id) {
    throw new Error(`Unable to find user id for ${username}.`);
  }

  return user.id;
}

async function submitInviteForm(token, fields = {}) {
  const adminHtml = await getAdminHtml(token);
  const actionId = getInviteActionId(adminHtml);
  const form = new FormData();

  form.set(actionId, "");

  for (const [key, value] of Object.entries(fields)) {
    if (Array.isArray(value)) {
      for (const item of value) {
        form.append(key, item);
      }
      continue;
    }

    form.set(key, value);
  }

  const response = await fetchWithWebRetry(`${webBaseUrl}/admin`, {
    method: "POST",
    headers: {
      Cookie: `${sessionCookieName}=${token}`
    },
    body: form,
    redirect: "follow"
  });

  const html = await response.text();

  if (!response.ok) {
    throw new Error(`Invite form submission failed: ${response.status} ${html}`);
  }

  return {
    url: response.url,
    html
  };
}

async function submitPayerOutreachForm(token, prescriptionId, actionId, channel, note) {
  const form = new FormData();

  form.set(actionId, "");
  form.set("prescriptionId", prescriptionId);
  form.set("insuranceIssueSubtype", "coverage_denied");
  form.set("channel", channel);
  form.set("note", note);

  const response = await fetchWithWebRetry(`${webBaseUrl}/admin`, {
    method: "POST",
    headers: {
      Cookie: `${sessionCookieName}=${token}`
    },
    body: form,
    redirect: "follow"
  });

  const html = await response.text();

  if (!response.ok) {
    throw new Error(`Payer outreach form submission failed: ${response.status} ${html}`);
  }

  return {
    url: response.url,
    html
  };
}

async function submitCarrierOutreachForm(token, prescriptionId, actionId, channel, note) {
  const form = new FormData();

  form.set(actionId, "");
  form.set("prescriptionId", prescriptionId);
  form.set("shipmentIssueSubtype", "carrier_scan_missing");
  form.set("channel", channel);
  form.set("note", note);

  const response = await fetchWithWebRetry(`${webBaseUrl}/admin`, {
    method: "POST",
    headers: {
      Cookie: `${sessionCookieName}=${token}`
    },
    body: form,
    redirect: "follow"
  });

  const html = await response.text();

  if (!response.ok) {
    throw new Error(`Carrier outreach form submission failed: ${response.status} ${html}`);
  }

  return {
    url: response.url,
    html
  };
}

async function submitInsuranceResolutionForm(token, prescriptionId, actionId, resolution, channel, note) {
  const form = new FormData();

  form.set(actionId, "");
  form.set("prescriptionId", prescriptionId);
  form.set("insuranceIssueSubtype", "coverage_denied");
  form.set("resolution", resolution);
  form.set("channel", channel);
  form.set("note", note);

  const response = await fetchWithWebRetry(`${webBaseUrl}/admin`, {
    method: "POST",
    headers: {
      Cookie: `${sessionCookieName}=${token}`
    },
    body: form,
    redirect: "follow"
  });

  const html = await response.text();

  if (!response.ok) {
    throw new Error(`Insurance resolution form submission failed: ${response.status} ${html}`);
  }

  return {
    url: response.url,
    html
  };
}

async function submitShipmentResolutionForm(token, prescriptionId, actionId, resolution, channel, note) {
  const form = new FormData();

  form.set(actionId, "");
  form.set("prescriptionId", prescriptionId);
  form.set("shipmentIssueSubtype", "carrier_scan_missing");
  form.set("resolution", resolution);
  form.set("channel", channel);
  form.set("note", note);

  const response = await fetchWithWebRetry(`${webBaseUrl}/admin`, {
    method: "POST",
    headers: {
      Cookie: `${sessionCookieName}=${token}`
    },
    body: form,
    redirect: "follow"
  });

  const html = await response.text();

  if (!response.ok) {
    throw new Error(`Shipment resolution form submission failed: ${response.status} ${html}`);
  }

  return {
    url: response.url,
    html
  };
}

async function submitPrescriberOutreachForm(token, prescriptionId, actionId, channel, note) {
  const form = new FormData();

  form.set(actionId, "");
  form.set("prescriptionId", prescriptionId);
  form.set("prescriberIssueSubtype", "clarification_needed");
  form.set("channel", channel);
  form.set("note", note);

  const response = await fetchWithWebRetry(`${webBaseUrl}/admin`, {
    method: "POST",
    headers: {
      Cookie: `${sessionCookieName}=${token}`
    },
    body: form,
    redirect: "follow"
  });

  const html = await response.text();

  if (!response.ok) {
    throw new Error(`Prescriber outreach form submission failed: ${response.status} ${html}`);
  }

  return {
    url: response.url,
    html
  };
}

async function submitSupplierOutreachForm(token, prescriptionId, actionId, channel, note) {
  const form = new FormData();

  form.set(actionId, "");
  form.set("prescriptionId", prescriptionId);
  form.set("inventoryIssueSubtype", "manufacturer_backorder");
  form.set("channel", channel);
  form.set("note", note);

  const response = await fetchWithWebRetry(`${webBaseUrl}/admin`, {
    method: "POST",
    headers: {
      Cookie: `${sessionCookieName}=${token}`
    },
    body: form,
    redirect: "follow"
  });

  const html = await response.text();

  if (!response.ok) {
    throw new Error(`Supplier outreach form submission failed: ${response.status} ${html}`);
  }

  return {
    url: response.url,
    html
  };
}

async function submitSchedulingOutreachForm(token, prescriptionId, actionId, channel, note) {
  const form = new FormData();

  form.set(actionId, "");
  form.set("prescriptionId", prescriptionId);
  form.set("schedulingFulfillmentIssueSubtype", "delivery_window_coordination");
  form.set("channel", channel);
  form.set("note", note);

  const response = await fetchWithWebRetry(`${webBaseUrl}/admin`, {
    method: "POST",
    headers: {
      Cookie: `${sessionCookieName}=${token}`
    },
    body: form,
    redirect: "follow"
  });

  const html = await response.text();

  if (!response.ok) {
    throw new Error(`Scheduling outreach form submission failed: ${response.status} ${html}`);
  }

  return {
    url: response.url,
    html
  };
}

async function submitReassignForm(token, prescriptionId, actionId, assignedPharmacistUsername, note) {
  const form = new FormData();

  form.set(actionId, "");
  form.set("prescriptionId", prescriptionId);
  form.set("assignedPharmacistUsername", assignedPharmacistUsername);
  form.set("note", note);

  const response = await fetchWithWebRetry(`${webBaseUrl}/admin`, {
    method: "POST",
    headers: {
      Cookie: `${sessionCookieName}=${token}`
    },
    body: form,
    redirect: "follow"
  });

  const html = await response.text();

  if (!response.ok) {
    throw new Error(`Reassign form submission failed: ${response.status} ${html}`);
  }

  return {
    url: response.url,
    html
  };
}

async function submitWorkflowForm(token, prescriptionId, actionId, workflowState, note, overrides = {}) {
  const form = new FormData();

  form.set(actionId, "");
  form.set("prescriptionId", prescriptionId);
  form.set("workflowState", workflowState);
  form.set("reason", overrides.reason ?? "");
  form.set("shipmentIssueSubtype", overrides.shipmentIssueSubtype ?? "");
  form.set("insuranceIssueSubtype", overrides.insuranceIssueSubtype ?? "");
  form.set("prescriberIssueSubtype", overrides.prescriberIssueSubtype ?? "");
  form.set("inventoryIssueSubtype", overrides.inventoryIssueSubtype ?? "");
  form.set("schedulingFulfillmentIssueSubtype", overrides.schedulingFulfillmentIssueSubtype ?? "");
  form.set("note", note);
  form.set("snoozedUntil", overrides.snoozedUntil ?? "");

  const response = await fetchWithWebRetry(`${webBaseUrl}/admin`, {
    method: "POST",
    headers: {
      Cookie: `${sessionCookieName}=${token}`
    },
    body: form,
    redirect: "follow"
  });

  const html = await response.text();

  if (!response.ok) {
    throw new Error(`Workflow form submission failed: ${response.status} ${html}`);
  }

  return {
    url: response.url,
    html
  };
}

async function submitPasswordResetForm(token, username) {
  const adminHtml = await getAdminHtml(token);
  const { actionId } = getPasswordResetFormDetails(adminHtml, username);
  const userId = await getUserIdByUsername(token, username);
  const form = new FormData();

  form.set(actionId, "");
  form.set("userId", userId);
  form.set("username", username);

  const response = await fetchWithWebRetry(`${webBaseUrl}/admin`, {
    method: "POST",
    headers: {
      Cookie: `${sessionCookieName}=${token}`
    },
    body: form,
    redirect: "follow"
  });

  const html = await response.text();

  if (!response.ok) {
    throw new Error(`Password reset form submission failed: ${response.status} ${html}`);
  }

  return {
    url: response.url,
    html
  };
}

async function run(name, fn) {
  try {
    await fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}`);
    throw error;
  }
}

const token = await login();
await waitForAdminReady(token);

await run("authenticated admin dashboard renders", async () => {
  const html = await getAdminHtml(token);

  assert.match(html, /Admin Console/);
  assert.match(html, /Run the pharmacy control tower across blocked, overdue, and unowned work/);
});

await run("shipment resolution error banner renders live", async () => {
  const html = await getAdminHtml(
    token,
    "?errorAction=shipment_resolved&error=Carrier%20API%20unavailable"
  );

  assert.match(html, /The shipment workflow could not be resolved\.\s*Carrier API unavailable/);
});

await run("workflow family reset error banner renders live", async () => {
  const html = await getAdminHtml(
    token,
    "?errorAction=workflow_family_reset&error=Confirm%20the%20family%20reset%20before%20continuing"
  );

  assert.match(
    html,
    /The selected family workflow policy could not be reset\.\s*Confirm the family reset before continuing/
  );
});

await run("workflow family reset success banner renders live", async () => {
  const html = await getAdminHtml(
    token,
    "?updated=1&action=workflow_family_reset&family=patient_response"
  );

  assert.match(html, /The patient response family policy was reset to default\./);
});

await run("invite form error banner renders after a real invalid submission", async () => {
  const result = await submitInviteForm(token, {
    role: "pharmacist",
    accessScope: "assigned",
    assignedPatientIds: ""
  });

  assert.match(result.url, /\/admin\?error=.*errorAction=invite_user/);
  assert.match(
    result.html,
    /The user invitation could not be created\.\s*User invitation details were missing\./
  );
});

await run("invite form success banner renders after a real submission", async () => {
  const username = `smoke.${Date.now()}@example.com`;
  const result = await submitInviteForm(token, {
    username,
    displayName: "Smoke Admin Invite",
    role: "pharmacist",
    accessScope: "assigned",
    assignedPatientIds: "",
    workflowPermissions: [
      "queue:view",
      "prescription:status:update",
      "audit:view",
      "events:view",
      "notifications:view"
    ]
  });

  assert.match(result.url, new RegExp(`/admin\\?updated=1&action=invite_user&username=${encodeURIComponent(username).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
  assert.match(
    result.html,
    new RegExp(
      `Invite created for ${escapeRegExp(username)}\\.\\s*Refreshes should now show its notification progress here\\.`
    )
  );
});

await run("control-tower reassignment form updates the rendered owner and restores it", async () => {
  const adminHtml = await getAdminHtml(token);
  const { actionId, prescriptionId, currentOwner, alternateOwner } = getFirstReassignFormDetails(adminHtml);
  const updated = await submitReassignForm(
    token,
    prescriptionId,
    actionId,
    alternateOwner,
    `Smoke reassignment to ${alternateOwner}`
  );

  assert.match(
    updated.html,
    new RegExp(
      `${escapeRegExp(prescriptionId)}[\\s\\S]*?owner: <!-- -->${escapeRegExp(alternateOwner)}`
    )
  );

  const restored = await submitReassignForm(
    token,
    prescriptionId,
    actionId,
    currentOwner,
    `Smoke restore to ${currentOwner || "unassigned"}`
  );

  assert.match(
    restored.html,
    new RegExp(
      `${escapeRegExp(prescriptionId)}[\\s\\S]*?owner: <!-- -->${escapeRegExp(currentOwner || "unassigned")}`
    )
  );
});

await run("control-tower workflow form updates the rendered workflow state and restores it", async () => {
  const adminHtml = await getAdminHtml(token);
  const { actionId, prescriptionId, currentWorkflowState, alternateWorkflowState } =
    getFirstWorkflowFormDetails(adminHtml);
  const updated = await submitWorkflowForm(
    token,
    prescriptionId,
    actionId,
    alternateWorkflowState,
    `Smoke workflow move to ${alternateWorkflowState}`
  );

  assert.match(
    updated.html,
    new RegExp(
      `${escapeRegExp(prescriptionId)}[\\s\\S]*?workflow[\\s\\S]*?${escapeRegExp(alternateWorkflowState)}`
    )
  );

  const restored = await submitWorkflowForm(
    token,
    prescriptionId,
    actionId,
    currentWorkflowState,
    `Smoke workflow restore to ${currentWorkflowState}`
  );

  assert.match(
    restored.html,
    new RegExp(
      `${escapeRegExp(prescriptionId)}[\\s\\S]*?workflow[\\s\\S]*?${escapeRegExp(currentWorkflowState)}`
    )
  );
});

await run("control-tower payer outreach form appends a rendered outreach attempt", async () => {
  const adminHtml = await getAdminHtml(token);
  const { actionId: workflowActionId, prescriptionId, currentWorkflowState } =
    getFirstWorkflowFormDetails(adminHtml);
  await submitWorkflowForm(
    token,
    prescriptionId,
    workflowActionId,
    "blocked",
    "Smoke workflow move to insurance issue",
    {
      reason: "insurance_issue",
      insuranceIssueSubtype: "coverage_denied"
    }
  );

  try {
    const insuranceHtml = await getAdminHtml(token);
    const { actionId, defaultChannel } = getFirstPayerOutreachFormDetails(insuranceHtml);
    const note = `Smoke payer outreach note ${Date.now()}`;
    const result = await submitPayerOutreachForm(
      token,
      prescriptionId,
      actionId,
      defaultChannel,
      note
    );

    assertRenderedTimelineEntry(result.html, note, "payer outreach:");
    assert.match(result.html, new RegExp(escapeRegExp(prescriptionId)));
  } finally {
    await submitWorkflowForm(
      token,
      prescriptionId,
      workflowActionId,
      currentWorkflowState,
      `Smoke workflow restore to ${currentWorkflowState}`
    );
  }
});

await run("control-tower prescriber outreach form appends a rendered outreach attempt", async () => {
  const adminHtml = await getAdminHtml(token);
  const { actionId: workflowActionId, prescriptionId, currentWorkflowState } =
    getFirstWorkflowFormDetails(adminHtml);
  await submitWorkflowForm(
    token,
    prescriptionId,
    workflowActionId,
    "blocked",
    "Smoke workflow move to provider question",
    {
      reason: "provider_question",
      prescriberIssueSubtype: "clarification_needed"
    }
  );

  try {
    const prescriberHtml = await getAdminHtml(token);
    const { actionId, defaultChannel } = getFirstPrescriberOutreachFormDetails(prescriberHtml);
    const note = `Smoke prescriber outreach note ${Date.now()}`;
    const result = await submitPrescriberOutreachForm(
      token,
      prescriptionId,
      actionId,
      defaultChannel,
      note
    );

    assertRenderedTimelineEntry(result.html, note, "prescriber outreach:");
    assert.match(result.html, new RegExp(escapeRegExp(prescriptionId)));
  } finally {
    await submitWorkflowForm(
      token,
      prescriptionId,
      workflowActionId,
      currentWorkflowState,
      `Smoke workflow restore to ${currentWorkflowState}`
    );
  }
});

await run("control-tower supplier outreach form appends a rendered outreach attempt", async () => {
  const adminHtml = await getAdminHtml(token);
  const { actionId: workflowActionId, prescriptionId, currentWorkflowState } =
    getFirstWorkflowFormDetails(adminHtml);
  await submitWorkflowForm(
    token,
    prescriptionId,
    workflowActionId,
    "blocked",
    "Smoke workflow move to inventory shortage",
    {
      reason: "inventory_shortage",
      inventoryIssueSubtype: "manufacturer_backorder"
    }
  );

  try {
    const inventoryHtml = await getAdminHtml(token);
    const { actionId, defaultChannel } = getFirstSupplierOutreachFormDetails(inventoryHtml);
    const note = `Smoke supplier outreach note ${Date.now()}`;
    const result = await submitSupplierOutreachForm(
      token,
      prescriptionId,
      actionId,
      defaultChannel,
      note
    );

    assertRenderedTimelineEntry(result.html, note, "supplier outreach:");
    assert.match(result.html, new RegExp(escapeRegExp(prescriptionId)));
  } finally {
    await submitWorkflowForm(
      token,
      prescriptionId,
      workflowActionId,
      currentWorkflowState,
      `Smoke workflow restore to ${currentWorkflowState}`
    );
  }
});

await run("control-tower scheduling outreach form appends a rendered outreach attempt", async () => {
  const adminHtml = await getAdminHtml(token);
  const { actionId: workflowActionId, prescriptionId, currentWorkflowState } =
    getFirstWorkflowFormDetails(adminHtml);
  await submitWorkflowForm(
    token,
    prescriptionId,
    workflowActionId,
    "blocked",
    "Smoke workflow move to fulfillment delay",
    {
      reason: "fulfillment_delay",
      schedulingFulfillmentIssueSubtype: "delivery_window_coordination"
    }
  );

  try {
    const schedulingHtml = await getAdminHtml(token);
    const { actionId, defaultChannel } = getFirstSchedulingOutreachFormDetails(schedulingHtml);
    const note = `Smoke scheduling outreach note ${Date.now()}`;
    const result = await submitSchedulingOutreachForm(
      token,
      prescriptionId,
      actionId,
      defaultChannel,
      note
    );

    assertRenderedTimelineEntry(result.html, note, "scheduling outreach:");
    assert.match(result.html, new RegExp(escapeRegExp(prescriptionId)));
  } finally {
    await submitWorkflowForm(
      token,
      prescriptionId,
      workflowActionId,
      currentWorkflowState,
      `Smoke workflow restore to ${currentWorkflowState}`
    );
  }
});

await run("control-tower carrier outreach form appends a rendered outreach attempt", async () => {
  const adminHtml = await getAdminHtml(token);
  const { actionId: workflowActionId, prescriptionId, currentWorkflowState } =
    getFirstWorkflowFormDetails(adminHtml);
  await submitWorkflowForm(
    token,
    prescriptionId,
    workflowActionId,
    "blocked",
    "Smoke workflow move to shipment exception",
    {
      reason: "shipment_exception",
      shipmentIssueSubtype: "carrier_scan_missing"
    }
  );

  try {
    const shipmentHtml = await getAdminHtml(token);
    const { actionId, defaultChannel } = getFirstCarrierOutreachFormDetails(shipmentHtml);
    const note = `Smoke carrier outreach note ${Date.now()}`;
    const result = await submitCarrierOutreachForm(
      token,
      prescriptionId,
      actionId,
      defaultChannel,
      note
    );

    assertRenderedTimelineEntry(result.html, note, "carrier outreach:");
    assert.match(result.html, new RegExp(escapeRegExp(prescriptionId)));
  } finally {
    await submitWorkflowForm(
      token,
      prescriptionId,
      workflowActionId,
      currentWorkflowState,
      `Smoke workflow restore to ${currentWorkflowState}`
    );
  }
});

await run("control-tower insurance resolution redirects to the prescription drill-down and renders the resolved outcome", async () => {
  const adminHtml = await getAdminHtml(token);
  const { actionId: workflowActionId, prescriptionId, currentWorkflowState } =
    getFirstWorkflowFormDetails(adminHtml);
  await submitWorkflowForm(
    token,
    prescriptionId,
    workflowActionId,
    "blocked",
    "Smoke workflow move to insurance issue",
    {
      reason: "insurance_issue",
      insuranceIssueSubtype: "coverage_denied"
    }
  );

  try {
    const insuranceHtml = await getAdminHtml(token, `?filterPrescriptionId=${encodeURIComponent(prescriptionId)}`);
    const { actionId, defaultResolution, defaultChannel } = getFirstInsuranceResolutionFormDetails(insuranceHtml);
    const note = `Smoke insurance resolution note ${Date.now()}`;
    await submitInsuranceResolutionForm(
      token,
      prescriptionId,
      actionId,
      defaultResolution,
      defaultChannel,
      note
    );
    const resolvedHtml = await getAdminHtml(token, `?filterPrescriptionId=${encodeURIComponent(prescriptionId)}`);

    assert.match(resolvedHtml, new RegExp(`${escapeRegExp(prescriptionId)}[\\s\\S]*?workflow[\\s\\S]*?pending`));
    assert.match(resolvedHtml, /coverage outcome:/);
    assert.match(resolvedHtml, new RegExp(escapeRegExp(note)));
  } finally {
    await submitWorkflowForm(
      token,
      prescriptionId,
      workflowActionId,
      currentWorkflowState,
      `Smoke workflow restore to ${currentWorkflowState}`
    );
  }
});

await run("control-tower shipment resolution redirects to the prescription drill-down and renders the resolved outcome", async () => {
  const adminHtml = await getAdminHtml(token);
  const { actionId: workflowActionId, prescriptionId, currentWorkflowState } =
    getFirstWorkflowFormDetails(adminHtml);
  await submitWorkflowForm(
    token,
    prescriptionId,
    workflowActionId,
    "blocked",
    "Smoke workflow move to shipment exception",
    {
      reason: "shipment_exception",
      shipmentIssueSubtype: "carrier_scan_missing"
    }
  );

  try {
    const shipmentHtml = await getAdminHtml(token, `?filterPrescriptionId=${encodeURIComponent(prescriptionId)}`);
    const { actionId, defaultResolution, defaultChannel } = getFirstShipmentResolutionFormDetails(shipmentHtml);
    const note = `Smoke shipment resolution note ${Date.now()}`;
    await submitShipmentResolutionForm(
      token,
      prescriptionId,
      actionId,
      defaultResolution,
      defaultChannel,
      note
    );
    const resolvedHtml = await getAdminHtml(token, `?filterPrescriptionId=${encodeURIComponent(prescriptionId)}`);

    assert.match(resolvedHtml, new RegExp(`${escapeRegExp(prescriptionId)}[\\s\\S]*?workflow[\\s\\S]*?pending`));
    assert.match(resolvedHtml, /shipment outcome:/);
    assert.match(resolvedHtml, new RegExp(escapeRegExp(note)));
  } finally {
    await submitWorkflowForm(
      token,
      prescriptionId,
      workflowActionId,
      currentWorkflowState,
      `Smoke workflow restore to ${currentWorkflowState}`
    );
  }
});

await run("invited users do not show a reset-link action before first password setup", async () => {
  const username = `smoke.${Date.now()}@example.com`;
  await submitInviteForm(token, {
    username,
    displayName: "Smoke Invite Only",
    role: "pharmacist",
    accessScope: "assigned",
    assignedPatientIds: "",
    workflowPermissions: [
      "queue:view",
      "prescription:status:update",
      "audit:view",
      "events:view",
      "notifications:view"
    ]
  });
  const html = await getAdminHtml(token);

  assert.doesNotMatch(
    html,
    new RegExp(
      `<input type="hidden" name="username" value="${escapeRegExp(username)}"\\/><button type="submit">Generate reset link<\\/button>`
    )
  );
  assert.match(
    html,
    /Password reset links become available after the user sets an initial password\./
  );
});

await run("password reset success banner renders after a real managed-user submission", async () => {
  const username = "pharmacist";
  const result = await submitPasswordResetForm(token, username);

  assert.match(
    result.url,
    new RegExp(`/admin\\?updated=1&action=password_reset_generated&username=${escapeRegExp(encodeURIComponent(username))}`)
  );
  assert.match(
    result.html,
    new RegExp(
      `Password reset created for ${escapeRegExp(username)}\\.\\s*The newest inbox message should contain the reset link\\.`
    )
  );
});

await run("threshold settings error banner renders live", async () => {
  const html = await getAdminHtml(
    token,
    "?errorAction=thresholds_updated&error=Select%20at%20least%20one%20shipment%20health%20signal"
  );

  assert.match(
    html,
    /Operational alert thresholds could not be saved\.\s*Select at least one shipment health signal/
  );
});

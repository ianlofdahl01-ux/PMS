import { createServer } from "node:http";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import "../../../packages/config/src";

type SendEmailRequest = {
  notificationId?: string;
  eventId?: string;
  channel?: string;
  to?: string;
  from?: string;
  message?: string;
  recipientId?: string;
};

type InboxMessage = {
  id: string;
  providerMessageId: string;
  notificationId?: string;
  eventId?: string;
  recipientId?: string;
  to: string;
  from: string;
  message: string;
  acceptedAt: string;
  deliveryStatus: "sent" | "delivered";
  deliveredAt?: string;
};

const providerPort = Number(process.env.TEST_EMAIL_PROVIDER_PORT ?? "4100");
const webhookUrl =
  process.env.TEST_EMAIL_WEBHOOK_URL ?? "http://localhost:4000/notifications/webhooks/email";
const webhookSecret = process.env.TEST_EMAIL_WEBHOOK_SECRET ?? process.env.NOTIFICATION_WEBHOOK_SECRET ?? "";
const deliveryDelayMs = Number(process.env.TEST_EMAIL_DELIVERY_DELAY_MS ?? "750");

function resolveDataDirectory() {
  const directPath = path.resolve(process.cwd(), "data");

  if (existsSync(directPath)) {
    return directPath;
  }

  return path.resolve(process.cwd(), "..", "..", "data");
}

const inboxPath = path.join(resolveDataDirectory(), "test-email-inbox.json");

function buildMessageId(prefix: string) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

async function ensureInboxFile() {
  await mkdir(path.dirname(inboxPath), { recursive: true });

  if (!existsSync(inboxPath)) {
    await writeFile(inboxPath, "[]\n", "utf8");
  }
}

async function readInbox(): Promise<InboxMessage[]> {
  await ensureInboxFile();
  const raw = await readFile(inboxPath, "utf8");
  return JSON.parse(raw) as InboxMessage[];
}

async function writeInbox(messages: InboxMessage[]) {
  await ensureInboxFile();
  await writeFile(inboxPath, `${JSON.stringify(messages, null, 2)}\n`, "utf8");
}

function sendJson(response: import("node:http").ServerResponse, statusCode: number, payload: unknown) {
  response.writeHead(statusCode, { "Content-Type": "application/json" });
  response.end(JSON.stringify(payload));
}

function sendHtml(response: import("node:http").ServerResponse, html: string) {
  response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  response.end(html);
}

async function readBody<T>(request: import("node:http").IncomingMessage): Promise<T> {
  const chunks: Buffer[] = [];

  for await (const chunk of request) {
    chunks.push(Buffer.from(chunk));
  }

  return JSON.parse(Buffer.concat(chunks).toString("utf8")) as T;
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\"", "&quot;")
    .replaceAll("'", "&#39;");
}

function renderInboxPage(messages: InboxMessage[], address?: string) {
  const title = address ? `Inbox for ${address}` : "Test Email Inbox";
  const items = messages
    .map((message) => {
      const acceptedAt = new Date(message.acceptedAt).toLocaleString();
      const deliveredAt = message.deliveredAt ? new Date(message.deliveredAt).toLocaleString() : "pending";

      return `
        <article class="card">
          <h2>${escapeHtml(message.to)}</h2>
          <p><strong>from:</strong> ${escapeHtml(message.from)}</p>
          <p><strong>notification:</strong> ${escapeHtml(message.notificationId ?? "n/a")}</p>
          <p><strong>provider message:</strong> ${escapeHtml(message.providerMessageId)}</p>
          <p><strong>status:</strong> ${escapeHtml(message.deliveryStatus)}</p>
          <p><strong>accepted:</strong> ${escapeHtml(acceptedAt)}</p>
          <p><strong>delivered:</strong> ${escapeHtml(deliveredAt)}</p>
          <pre>${escapeHtml(message.message)}</pre>
        </article>
      `;
    })
    .join("");

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(title)}</title>
    <style>
      :root {
        color-scheme: light;
        font-family: "Segoe UI", sans-serif;
        background: #f4efe7;
        color: #1c1a18;
      }
      body {
        margin: 0;
        padding: 32px 18px 48px;
        background:
          radial-gradient(circle at top, rgba(182, 223, 229, 0.9), transparent 32%),
          linear-gradient(180deg, #fbf8f4 0%, #efe8de 100%);
      }
      main {
        max-width: 960px;
        margin: 0 auto;
      }
      h1 {
        margin-bottom: 8px;
      }
      .muted {
        color: #5f564f;
      }
      .grid {
        display: grid;
        gap: 16px;
        margin-top: 24px;
      }
      .card {
        border: 1px solid #d6cabd;
        border-radius: 16px;
        padding: 18px;
        background: rgba(255, 255, 255, 0.82);
        box-shadow: 0 16px 30px rgba(85, 73, 58, 0.08);
      }
      pre {
        white-space: pre-wrap;
        background: #f6f2ec;
        padding: 12px;
        border-radius: 12px;
        overflow-wrap: anywhere;
      }
    </style>
  </head>
  <body>
    <main>
      <h1>${escapeHtml(title)}</h1>
      <p class="muted">Messages are stored in ${escapeHtml(inboxPath)} and webhook-delivered back to the API gateway.</p>
      <div class="grid">
        ${items || '<article class="card"><h2>No messages yet</h2><p>Send an invite or password reset to populate this inbox.</p></article>'}
      </div>
    </main>
  </body>
</html>`;
}

async function queueDeliveredWebhook(message: InboxMessage) {
  setTimeout(async () => {
    const occurredAt = new Date().toISOString();
    const inbox = await readInbox();
    const current = inbox.find((entry) => entry.id === message.id);

    if (!current || current.deliveryStatus === "delivered") {
      return;
    }

    current.deliveryStatus = "delivered";
    current.deliveredAt = occurredAt;
    await writeInbox(inbox);

    try {
      const response = await fetch(webhookUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(webhookSecret ? { "x-notification-webhook-secret": webhookSecret } : {})
        },
        body: JSON.stringify({
          notificationId: current.notificationId,
          providerMessageId: current.providerMessageId,
          status: "delivered",
          occurredAt
        })
      });

      if (!response.ok) {
        throw new Error(`Webhook returned ${response.status}`);
      }
    } catch (error) {
      console.error("Failed to POST delivered webhook", error);
    }
  }, Math.max(0, deliveryDelayMs));
}

const server = createServer(async (request, response) => {
  try {
    if (!request.url || !request.method) {
      sendJson(response, 400, { error: "Invalid request" });
      return;
    }

    const url = new URL(request.url, `http://localhost:${providerPort}`);

    if (request.method === "GET" && url.pathname === "/messages") {
      const inbox = await readInbox();
      sendJson(response, 200, inbox);
      return;
    }

    if (request.method === "GET" && (url.pathname === "/" || url.pathname === "/inbox")) {
      const address = url.searchParams.get("address")?.trim().toLowerCase();
      const inbox = await readInbox();
      const filtered = address
        ? inbox.filter((message) => message.to.toLowerCase() === address)
        : inbox;

      sendHtml(response, renderInboxPage(filtered, address ?? undefined));
      return;
    }

    if (request.method === "POST" && url.pathname === "/messages") {
      const body = await readBody<SendEmailRequest>(request);

      if (body.channel !== "email" || !body.to?.trim() || !body.from?.trim() || !body.message?.trim()) {
        sendJson(response, 400, { error: "Expected email payload with to, from, and message" });
        return;
      }

      const acceptedAt = new Date().toISOString();
      const message: InboxMessage = {
        id: buildMessageId("msg"),
        providerMessageId: buildMessageId("provider"),
        notificationId: body.notificationId,
        eventId: body.eventId,
        recipientId: body.recipientId,
        to: body.to.trim(),
        from: body.from.trim(),
        message: body.message.trim(),
        acceptedAt,
        deliveryStatus: "sent"
      };

      const inbox = await readInbox();
      await writeInbox([message, ...inbox]);
      void queueDeliveredWebhook(message);

      sendJson(response, 202, {
        providerMessageId: message.providerMessageId,
        status: "sent"
      });
      return;
    }

    sendJson(response, 404, { error: "Route not found" });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected provider error";
    sendJson(response, 500, { error: message });
  }
});

server.listen(providerPort, () => {
  console.log(`Test email provider listening on http://localhost:${providerPort}`);
  console.log(`Inbox UI: http://localhost:${providerPort}/inbox`);
  console.log(`Webhook target: ${webhookUrl}`);
});

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { dataPaths } from "../../../packages/config/src";
import { ensurePostgresSchema, getPostgresPool, isPostgresEnabled } from "../../../packages/config/src/postgres";
import type { NotificationRecord } from "../../../packages/shared-contracts/src";

async function ensureFile(filePath: string) {
  await mkdir(path.dirname(filePath), { recursive: true });

  try {
    await readFile(filePath, "utf8");
  } catch {
    await writeFile(filePath, "[]", "utf8");
  }
}

function normalizeNotification(notification: NotificationRecord): NotificationRecord {
  return {
    ...notification,
    sourceEventType: notification.sourceEventType ?? "unknown",
    relatedPrescriptionId: notification.relatedPrescriptionId ?? undefined,
    status: notification.status ?? "generated",
    provider: notification.provider ?? "in_app",
    attemptCount: notification.attemptCount ?? 0,
    maxAttempts: notification.maxAttempts ?? 3,
    readAt: notification.readAt ?? undefined,
    dismissedAt: notification.dismissedAt ?? undefined,
    updatedAt: notification.updatedAt ?? notification.createdAt
  };
}

export async function readNotifications(): Promise<NotificationRecord[]> {
  if (isPostgresEnabled()) {
    await ensurePostgresSchema();
    const result = await getPostgresPool().query(
      `SELECT id, event_id, channel, recipient_id, recipient_address, message, status, provider,
              source_event_type, related_prescription_id,
              attempt_count, max_attempts, provider_message_id, last_error, last_attempt_at,
              next_retry_at, delivered_at, last_webhook_at, read_at, dismissed_at, created_at, updated_at
       FROM notifications
       ORDER BY created_at DESC
       LIMIT 100`
    );

    return result.rows.map((row) =>
      normalizeNotification({
      id: row.id,
      eventId: row.event_id,
      sourceEventType: row.source_event_type,
      relatedPrescriptionId: row.related_prescription_id ?? undefined,
      channel: row.channel,
      recipientId: row.recipient_id,
      recipientAddress: row.recipient_address,
      message: row.message,
      status: row.status,
      provider: row.provider,
      attemptCount: Number(row.attempt_count ?? 0),
      maxAttempts: Number(row.max_attempts ?? 3),
      providerMessageId: row.provider_message_id ?? undefined,
      lastError: row.last_error ?? undefined,
      lastAttemptAt: row.last_attempt_at instanceof Date ? row.last_attempt_at.toISOString() : row.last_attempt_at ?? undefined,
      nextRetryAt: row.next_retry_at instanceof Date ? row.next_retry_at.toISOString() : row.next_retry_at ?? undefined,
      deliveredAt: row.delivered_at instanceof Date ? row.delivered_at.toISOString() : row.delivered_at ?? undefined,
      lastWebhookAt: row.last_webhook_at instanceof Date ? row.last_webhook_at.toISOString() : row.last_webhook_at ?? undefined,
      readAt: row.read_at instanceof Date ? row.read_at.toISOString() : row.read_at ?? undefined,
      dismissedAt: row.dismissed_at instanceof Date ? row.dismissed_at.toISOString() : row.dismissed_at ?? undefined,
      createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
      updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at)
    })
    );
  }

  await ensureFile(dataPaths.notifications);
  const contents = await readFile(dataPaths.notifications, "utf8");
  return (JSON.parse(contents) as NotificationRecord[]).map(normalizeNotification);
}

export async function appendNotification(notification: NotificationRecord) {
  const normalized = normalizeNotification(notification);

  if (isPostgresEnabled()) {
    await ensurePostgresSchema();
    const result = await getPostgresPool().query(
      `INSERT INTO notifications (
         id, event_id, source_event_type, related_prescription_id, channel, recipient_id, recipient_address, message, status, provider,
         attempt_count, max_attempts, provider_message_id, last_error, last_attempt_at,
         next_retry_at, delivered_at, last_webhook_at, read_at, dismissed_at, created_at, updated_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22)
       ON CONFLICT (event_id) DO NOTHING`,
      [
        normalized.id,
        normalized.eventId,
        normalized.sourceEventType,
        normalized.relatedPrescriptionId ?? null,
        normalized.channel,
        normalized.recipientId,
        normalized.recipientAddress,
        normalized.message,
        normalized.status,
        normalized.provider,
        normalized.attemptCount,
        normalized.maxAttempts,
        normalized.providerMessageId ?? null,
        normalized.lastError ?? null,
        normalized.lastAttemptAt ?? null,
        normalized.nextRetryAt ?? null,
        normalized.deliveredAt ?? null,
        normalized.lastWebhookAt ?? null,
        normalized.readAt ?? null,
        normalized.dismissedAt ?? null,
        normalized.createdAt,
        normalized.updatedAt
      ]
    );
    return (result.rowCount ?? 0) > 0;
  }

  const notifications = await readNotifications();

  if (notifications.some((item) => item.eventId === normalized.eventId)) {
    return false;
  }

  notifications.unshift(normalized);
  await writeFile(dataPaths.notifications, JSON.stringify(notifications.slice(0, 100), null, 2), "utf8");
  return true;
}

export async function updateNotification(notification: NotificationRecord) {
  const normalized = normalizeNotification(notification);

  if (isPostgresEnabled()) {
    await ensurePostgresSchema();
    await getPostgresPool().query(
      `UPDATE notifications
       SET event_id = $2,
           source_event_type = $3,
           related_prescription_id = $4,
           channel = $5,
           recipient_id = $6,
           recipient_address = $7,
           message = $8,
           status = $9,
           provider = $10,
           attempt_count = $11,
           max_attempts = $12,
           provider_message_id = $13,
           last_error = $14,
           last_attempt_at = $15,
           next_retry_at = $16,
           delivered_at = $17,
           last_webhook_at = $18,
           read_at = $19,
           dismissed_at = $20,
           created_at = $21,
           updated_at = $22
       WHERE id = $1`,
      [
        normalized.id,
        normalized.eventId,
        normalized.sourceEventType,
        normalized.relatedPrescriptionId ?? null,
        normalized.channel,
        normalized.recipientId,
        normalized.recipientAddress,
        normalized.message,
        normalized.status,
        normalized.provider,
        normalized.attemptCount,
        normalized.maxAttempts,
        normalized.providerMessageId ?? null,
        normalized.lastError ?? null,
        normalized.lastAttemptAt ?? null,
        normalized.nextRetryAt ?? null,
        normalized.deliveredAt ?? null,
        normalized.lastWebhookAt ?? null,
        normalized.readAt ?? null,
        normalized.dismissedAt ?? null,
        normalized.createdAt,
        normalized.updatedAt
      ]
    );
    return normalized;
  }

  const notifications = await readNotifications();
  const index = notifications.findIndex((item) => item.id === normalized.id);

  if (index === -1) {
    throw new Error(`Notification ${normalized.id} not found`);
  }

  notifications[index] = normalized;
  await writeFile(dataPaths.notifications, JSON.stringify(notifications.slice(0, 100), null, 2), "utf8");
  return normalized;
}

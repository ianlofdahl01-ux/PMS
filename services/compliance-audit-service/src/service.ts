import type { AuditLogEntry } from "../../../packages/shared-contracts/src";
import { appendAuditLog, readAuditLogs } from "./repository";

function buildAuditId() {
  return `audit_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export async function recordAuditEvent(
  input: Omit<AuditLogEntry, "id" | "createdAt">
): Promise<AuditLogEntry> {
  const entry: AuditLogEntry = {
    ...input,
    id: buildAuditId(),
    createdAt: new Date().toISOString()
  };

  await appendAuditLog(entry);
  return entry;
}

export async function listAuditEvents() {
  return readAuditLogs();
}

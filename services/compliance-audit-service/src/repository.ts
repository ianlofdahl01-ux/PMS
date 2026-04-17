import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { dataPaths } from "../../../packages/config/src";
import { ensurePostgresSchema, getPostgresPool, isPostgresEnabled } from "../../../packages/config/src/postgres";
import type { AuditLogEntry } from "../../../packages/shared-contracts/src";

async function ensureFile(filePath: string) {
  await mkdir(path.dirname(filePath), { recursive: true });

  try {
    await readFile(filePath, "utf8");
  } catch {
    await writeFile(filePath, "[]", "utf8");
  }
}

export async function readAuditLogs(): Promise<AuditLogEntry[]> {
  if (isPostgresEnabled()) {
    await ensurePostgresSchema();
    const result = await getPostgresPool().query(
      `SELECT id, actor_id, actor_role, action, target_type, target_id, details, created_at
       FROM audit_logs
       ORDER BY created_at DESC
       LIMIT 100`
    );

    return result.rows.map((row) => ({
      id: row.id,
      actorId: row.actor_id,
      actorRole: row.actor_role,
      action: row.action,
      targetType: row.target_type,
      targetId: row.target_id,
      details: row.details,
      createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at)
    }));
  }

  await ensureFile(dataPaths.auditLogs);
  const contents = await readFile(dataPaths.auditLogs, "utf8");
  return JSON.parse(contents) as AuditLogEntry[];
}

export async function appendAuditLog(entry: AuditLogEntry) {
  if (isPostgresEnabled()) {
    await ensurePostgresSchema();
    await getPostgresPool().query(
      `INSERT INTO audit_logs (id, actor_id, actor_role, action, target_type, target_id, details, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)`,
      [
        entry.id,
        entry.actorId,
        entry.actorRole,
        entry.action,
        entry.targetType,
        entry.targetId,
        JSON.stringify(entry.details),
        entry.createdAt
      ]
    );
    return;
  }

  const entries = await readAuditLogs();
  entries.unshift(entry);
  await writeFile(dataPaths.auditLogs, JSON.stringify(entries.slice(0, 100), null, 2), "utf8");
}

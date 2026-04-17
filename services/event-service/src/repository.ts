import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { dataPaths } from "../../../packages/config/src";
import { ensurePostgresSchema, getPostgresPool, isPostgresEnabled } from "../../../packages/config/src/postgres";
import type { DomainEvent } from "../../../packages/shared-contracts/src";

async function ensureFile(filePath: string) {
  await mkdir(path.dirname(filePath), { recursive: true });

  try {
    await readFile(filePath, "utf8");
  } catch {
    await writeFile(filePath, "[]", "utf8");
  }
}

export async function appendDomainEvent(event: DomainEvent) {
  if (isPostgresEnabled()) {
    await ensurePostgresSchema();
    await getPostgresPool().query(
      `INSERT INTO domain_events (id, event_type, aggregate_type, aggregate_id, payload, created_at)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6)`,
      [
        event.id,
        event.eventType,
        event.aggregateType,
        event.aggregateId,
        JSON.stringify(event.payload),
        event.createdAt
      ]
    );
    return;
  }

  await ensureFile(dataPaths.events);
  const contents = await readFile(dataPaths.events, "utf8");
  const events = JSON.parse(contents) as DomainEvent[];
  events.unshift(event);
  await writeFile(dataPaths.events, JSON.stringify(events.slice(0, 100), null, 2), "utf8");
}

export async function readDomainEvents(): Promise<DomainEvent[]> {
  if (isPostgresEnabled()) {
    await ensurePostgresSchema();
    const result = await getPostgresPool().query(
      `SELECT id, event_type, aggregate_type, aggregate_id, payload, created_at
       FROM domain_events
       ORDER BY created_at DESC
       LIMIT 100`
    );

    return result.rows.map((row) => ({
      id: row.id,
      eventType: row.event_type,
      aggregateType: row.aggregate_type,
      aggregateId: row.aggregate_id,
      payload: row.payload,
      createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at)
    })) as DomainEvent[];
  }

  await ensureFile(dataPaths.events);
  const contents = await readFile(dataPaths.events, "utf8");
  return JSON.parse(contents) as DomainEvent[];
}

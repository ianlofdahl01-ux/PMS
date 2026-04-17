import type { DomainEvent } from "../../../packages/shared-contracts/src";
import { consumeDomainEvents } from "../../notification-service/src/service";
import { appendDomainEvent, readDomainEvents } from "./repository";

function buildEventId() {
  return `evt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export async function publishDomainEvent(
  input: Omit<DomainEvent, "id" | "createdAt">
): Promise<DomainEvent> {
  const event: DomainEvent = {
    ...input,
    id: buildEventId(),
    createdAt: new Date().toISOString()
  } as DomainEvent;

  await appendDomainEvent(event);
  await consumeDomainEvents([event]);
  return event;
}

export async function listDomainEvents() {
  return readDomainEvents();
}

import { readDomainEvents } from "./repository";

async function main() {
  const events = await readDomainEvents();
  console.log("Event service booting");
  console.log(`Loaded ${events.length} domain events from storage`);
}

void main();

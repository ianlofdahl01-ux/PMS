import { readAuditLogs } from "./repository";

async function main() {
  const logs = await readAuditLogs();
  console.log("Compliance audit service booting");
  console.log(`Loaded ${logs.length} audit entries from storage`);
}

void main();

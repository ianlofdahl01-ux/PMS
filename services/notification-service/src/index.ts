import { readNotifications } from "./repository";

async function main() {
  const notifications = await readNotifications();
  console.log("Notification service booting");
  console.log(`Loaded ${notifications.length} notifications from storage`);
}

void main();

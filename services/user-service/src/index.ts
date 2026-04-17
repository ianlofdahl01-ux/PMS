import { readUsers } from "./repository";

async function main() {
  const users = await readUsers();
  console.log("User service booting");
  console.log(`Loaded ${users.length} users from storage`);
}

void main();

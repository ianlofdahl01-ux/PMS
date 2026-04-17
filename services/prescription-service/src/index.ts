import { readPrescriptions } from "./repository";

async function main() {
  const prescriptions = await readPrescriptions();
  console.log("Prescription service booting");
  console.log(`Loaded ${prescriptions.length} prescriptions from local storage`);
}

void main();

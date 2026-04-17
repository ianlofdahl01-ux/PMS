import { readPatients } from "./repository";

async function main() {
  const patients = await readPatients();
  console.log("Patient service booting");
  console.log(`Loaded ${patients.length} patients from local storage`);
}

void main();

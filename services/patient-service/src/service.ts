import type { CreatePatientInput, PatientProfile } from "../../../packages/shared-contracts/src";
import { readPatients, writePatients } from "./repository";

function buildPatientId() {
  return `patient_${Date.now()}`;
}

export async function createPatient(input: CreatePatientInput): Promise<PatientProfile> {
  const patient: PatientProfile = {
    id: buildPatientId(),
    firstName: input.firstName.trim(),
    lastName: input.lastName.trim(),
    email: input.email.trim().toLowerCase(),
    phone: input.phone.trim(),
    dateOfBirth: input.dateOfBirth
  };

  const patients = await readPatients();
  patients.push(patient);
  await writePatients(patients);

  return patient;
}

export async function getPatient(patientId: string): Promise<PatientProfile | null> {
  const patients = await readPatients();
  return patients.find((patient) => patient.id === patientId) ?? null;
}

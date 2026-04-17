export type PatientProfile = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  dateOfBirth: string;
};

export type CreatePatientInput = {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  dateOfBirth: string;
};

export type PatientSummary = Pick<
  PatientProfile,
  "id" | "firstName" | "lastName" | "email" | "phone" | "dateOfBirth"
>;

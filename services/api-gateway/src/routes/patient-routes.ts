export const patientRoutes = [
  {
    method: "POST",
    path: "/patients",
    target: "patient-service"
  },
  {
    method: "GET",
    path: "/patients/:patientId",
    target: "patient-service"
  }
] as const;

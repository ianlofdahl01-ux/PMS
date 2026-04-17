export const prescriptionRoutes = [
  {
    method: "POST",
    path: "/prescriptions",
    target: "prescription-service"
  },
  {
    method: "GET",
    path: "/prescriptions/:prescriptionId/status",
    target: "prescription-service"
  }
] as const;

export function shouldIncludeInAdminOperationsQueue(item) {
  return (
    item.worklist.executionBucket === "watch" ||
    item.worklist.agingBucket === "overdue" ||
    item.worklist.patientResponseNeedsReview ||
    !item.prescription.assignedPharmacistUsername
  );
}

export function selectAdminOperationsQueueSource(queue, filter = {}) {
  return filter.filterPrescriptionId?.trim()
    ? queue
    : queue.filter(shouldIncludeInAdminOperationsQueue);
}

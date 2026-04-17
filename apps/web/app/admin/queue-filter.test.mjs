import assert from "node:assert/strict";
import {
  selectAdminOperationsQueueSource,
  shouldIncludeInAdminOperationsQueue
} from "./queue-filter.mjs";

function run(name, fn) {
  try {
    fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}`);
    throw error;
  }
}

function buildQueueItem(overrides = {}) {
  return {
    prescription: {
      id: "rx_1",
      assignedPharmacistUsername: "pharmacist",
      ...overrides.prescription
    },
    worklist: {
      executionBucket: "active",
      agingBucket: "on_track",
      patientResponseNeedsReview: false,
      ...overrides.worklist
    }
  };
}

run("shouldIncludeInAdminOperationsQueue keeps watch queue items", () => {
  assert.equal(
    shouldIncludeInAdminOperationsQueue(
      buildQueueItem({
        worklist: {
          executionBucket: "watch"
        }
      })
    ),
    true
  );
});

run("shouldIncludeInAdminOperationsQueue excludes ordinary active owned work", () => {
  assert.equal(shouldIncludeInAdminOperationsQueue(buildQueueItem()), false);
});

run("selectAdminOperationsQueueSource keeps the full queue when filtering by prescription id", () => {
  const resolvedPending = buildQueueItem({
    prescription: {
      id: "rx_resolved"
    }
  });
  const stalledWatch = buildQueueItem({
    prescription: {
      id: "rx_watch"
    },
    worklist: {
      executionBucket: "watch"
    }
  });

  const queue = [resolvedPending, stalledWatch];
  const selected = selectAdminOperationsQueueSource(queue, {
    filterPrescriptionId: "rx_resolved"
  });

  assert.deepEqual(selected, queue);
});

run("selectAdminOperationsQueueSource trims to operational items without a prescription filter", () => {
  const resolvedPending = buildQueueItem({
    prescription: {
      id: "rx_resolved"
    }
  });
  const stalledWatch = buildQueueItem({
    prescription: {
      id: "rx_watch"
    },
    worklist: {
      executionBucket: "watch"
    }
  });

  const selected = selectAdminOperationsQueueSource([resolvedPending, stalledWatch], {});

  assert.deepEqual(selected, [stalledWatch]);
});

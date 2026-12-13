import assert from "node:assert/strict";
import test from "node:test";

import { buildBackupTimeline, diffBookings } from "../src/utils/backupTimeline.js";

const camp = { id: "1", organizationName: "Camp A", status: "Confirmed", attendeeCount: "20", name: "x", updatedAt: "t1" };

test("diffBookings finds added, removed, changed and cancelled bookings", () => {
  const before = [camp, { id: "2", organizationName: "Church B", status: "Confirmed" }, { id: "3", organizationName: "" }];
  const after = [
    { ...camp, attendeeCount: "25", name: "y", updatedAt: "t2" },
    { id: "2", organizationName: "Church B", status: "Cancelled" },
    { id: "4", organizationName: "School C" },
  ];

  const changes = diffBookings(before, after);
  const byId = Object.fromEntries(changes.map((change) => [change.id, change]));

  assert.equal(changes.length, 4);
  assert.deepEqual(byId["1"], {
    type: "changed",
    id: "1",
    name: "Camp A",
    fields: [{ key: "attendeeCount", before: "20", after: "25" }],
  });
  assert.equal(byId["2"].type, "cancelled");
  assert.deepEqual(byId["3"], { type: "removed", id: "3", name: "Unnamed Organization" });
  assert.deepEqual(byId["4"], { type: "added", id: "4", name: "School C" });
});

test("diffBookings reports a booking whose cancellation was undone as reinstated", () => {
  const [change] = diffBookings([{ id: "1", status: "Cancelled" }], [{ id: "1", status: "Confirmed" }]);
  assert.equal(change.type, "reinstated");
});

test("an unchanged booking and nested values compared by content give no change", () => {
  const booking = { id: "1", checklists: [{ done: true }] };
  assert.deepEqual(diffBookings([booking], [{ id: "1", checklists: [{ done: true }] }]), []);
});

test("buildBackupTimeline sorts by date and lists the newest step first", () => {
  const steps = buildBackupTimeline([
    { fileName: "c", createdAt: "2026-03-03T00:00:00Z", bookings: [camp, { id: "9" }] },
    { fileName: "a", createdAt: "2026-03-01T00:00:00Z", bookings: [] },
    { fileName: "b", createdAt: "2026-03-02T00:00:00Z", bookings: [camp] },
  ]);

  assert.deepEqual(steps.map((step) => [step.from.fileName, step.to.fileName]), [["b", "c"], ["a", "b"]]);
  assert.deepEqual(steps[0].changes.map((change) => change.type), ["added"]);
  assert.equal(buildBackupTimeline([{ createdAt: "x", bookings: [] }]).length, 0);
});

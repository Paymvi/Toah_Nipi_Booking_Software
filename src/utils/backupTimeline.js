/*
  Database History (Dev Mode): what changed in bookings between backups.

  Backups are snapshots, so a change is only seen as the difference between
  two files. Several edits made between two backups show up as one change.
*/

import { isClearlyCancelled } from "./bookingClassification.js";

// Copies of other fields (name = contactName, message = notes, groupSize =
// attendeeCount) or bookkeeping that changes with every save.
const IGNORED_FIELDS = new Set(["name", "message", "groupSize", "updatedAt"]);

const sameValue = (a, b) => JSON.stringify(a ?? "") === JSON.stringify(b ?? "");

export const bookingLabel = (booking) =>
  String(booking?.organizationName || "").trim() || "Unnamed Organization";

export function diffBookings(before = [], after = []) {
  const beforeById = new Map(before.map((b) => [String(b.id), b]));
  const afterById = new Map(after.map((b) => [String(b.id), b]));
  const changes = [];

  afterById.forEach((next, id) => {
    const prev = beforeById.get(id);
    if (!prev) {
      changes.push({ type: "added", id, name: bookingLabel(next) });
      return;
    }
    const fields = [...new Set([...Object.keys(prev), ...Object.keys(next)])]
      .filter((key) => !IGNORED_FIELDS.has(key) && !sameValue(prev[key], next[key]))
      .map((key) => ({ key, before: prev[key], after: next[key] }));
    if (fields.length === 0) return;

    const wasCancelled = isClearlyCancelled(prev);
    const isCancelled = isClearlyCancelled(next);
    const type = !wasCancelled && isCancelled ? "cancelled" : wasCancelled && !isCancelled ? "reinstated" : "changed";
    changes.push({ type, id, name: bookingLabel(next), fields });
  });

  beforeById.forEach((prev, id) => {
    if (!afterById.has(id)) changes.push({ type: "removed", id, name: bookingLabel(prev) });
  });

  return changes;
}

/*
  snapshots: [{ fileName, createdAt, bookings }] in any order.
  Returns one step per pair of neighbouring backups, newest first, each
  with the changes made between them. Steps with no changes are kept so
  the reader can see a backup ran and nothing changed.
*/
export function buildBackupTimeline(snapshots) {
  const sorted = [...snapshots].sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  const steps = [];
  for (let i = 1; i < sorted.length; i += 1) {
    steps.push({
      from: sorted[i - 1],
      to: sorted[i],
      changes: diffBookings(sorted[i - 1].bookings, sorted[i].bookings),
    });
  }
  return steps.reverse();
}

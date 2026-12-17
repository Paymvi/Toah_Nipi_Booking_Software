import test from "node:test";
import assert from "node:assert/strict";

import {
  buildLodgingSummary,
  describeCapacityOverflow,
  describeLodgingAvailability,
  describeLodgingConflict,
  findCapacityOverflows,
  findLodgingConflicts,
  getLodgingSaveWarnings,
  getBookingCalendarGroups,
  getBookingLodgingAssignments,
  getLodgingNights,
  getUnassignedGuestCount,
  withHousingGuestCount,
} from "../src/utils/lodgingUtils.js";
import { getGuestCount } from "../src/utils/mealPlan.js";
import { getGuestInfo } from "../src/utils/reportMetrics.js";
import { LODGING_BUILDINGS } from "../src/constants/lodgingConstants.js";

const groupOf = (summary, id) => summary.find((group) => group.id === id);

test("one summary format, camping written once", () => {
  const values = {
    lodgingBethel: "7",
    lodgingBethelUpperRoom1: "3",
    lodgingBethelUpperRoom2: "4",
    lodgingCamping: "3",
    lodgingCampingTent: "2",
    lodgingCampingRV: "1",
  };
  const summary = buildLodgingSummary(values);
  assert.equal(summary, "Bethel: Upper Floor - Room 1: 3, Room 2: 4; Camping: Tent: 2, RV: 1");
  assert.equal(summary.match(/Tent/g).length, 1);
});

test("Bethel Room 11 is on the Middle Floor once, under its saved key; Hebron 3rd has Rooms 1–4", () => {
  const values = {
    lodgingBethelLowerRoom11: "2",
    lodgingHebronThirdRoom1: "3",
    lodgingHebronThirdRoom4: "1",
  };
  assert.equal(
    buildLodgingSummary(values),
    "Bethel: Middle Floor - Room 11: 2; Hebron 3rd Floor: Third Floor - Room 1: 3, Room 4: 1"
  );
  const bethelRooms = LODGING_BUILDINGS.find((b) => b.id === "bethel").floors.flatMap((f) => f.rooms);
  assert.equal(bethelRooms.filter((room) => room.label === "Room 11").length, 1);
});

test("an edited total is not hidden behind stale room numbers", () => {
  const values = { lodgingBethel: "10", lodgingBethelUpperRoom1: "3", lodgingBethelUpperRoom2: "4" };
  assert.equal(buildLodgingSummary(values), "Bethel: 10");
});

test("buildings marked used without a count say so", () => {
  assert.equal(buildLodgingSummary({}, { lodgingDothan: true }), "Dothan: count unknown");
});

test("the building list has Ajalon, Camping and no Rustic Cottages", () => {
  const labels = LODGING_BUILDINGS.map((building) => building.label);
  assert.ok(labels.includes("Ajalon"));
  assert.ok(labels.includes("Camping"));
  assert.ok(!labels.some((label) => /rustic|aijalon/i.test(label)));
});

test("old spellings in imported text still match the right building", () => {
  const groups = getBookingCalendarGroups({ buildingsRooms: "Aijalon, Capurnum, GH" });
  assert.deepEqual(groups, ["ajalon", "capernaum", "guest-house"]);
  assert.deepEqual(getBookingCalendarGroups({ buildingsRooms: "Reserved field" }), []);
});

test("after the Housing tab is saved, removed buildings no longer count", () => {
  const booking = {
    roomName: "Bethel, Dothan",
    buildingsRooms: "Bethel: 40",
    rentalFormDetails: { lodgingBethel: "40", housingUsage: { lodgingBethel: true, lodgingDothan: false } },
  };
  assert.deepEqual(getBookingCalendarGroups(booking), ["bethel"]);
});

test("before the Housing tab is saved, imported text and counts combine", () => {
  const booking = { roomName: "Bethel, Dothan", buildingsRooms: "Bethel, Dothan", rentalFormDetails: { lodgingBethel: "30" } };
  const assignments = getBookingLodgingAssignments(booking);
  assert.deepEqual(assignments.map((entry) => entry.buildingId), ["bethel", "dothan"]);
  assert.equal(assignments[0].count, 30);
});

test("lodging is counted by night: the departure day is free", () => {
  assert.deepEqual(getLodgingNights({ startDate: "2026-06-01", endDate: "2026-06-03" }), ["2026-06-01", "2026-06-02"]);
  assert.deepEqual(getLodgingNights({ startDate: "2026-06-03", endDate: "2026-06-03" }), []);

  const groupA = { id: "a", organizationName: "Group A", startDate: "2026-06-01", endDate: "2026-06-03", rentalFormDetails: { lodgingBethel: "20" } };
  const groupB = { id: "b", organizationName: "Group B", startDate: "2026-06-03", endDate: "2026-06-05", rentalFormDetails: { lodgingBethel: "20" } };
  const nightOfJune3 = describeLodgingAvailability([groupA, groupB], "2026-06-03", "2026-06-04");
  assert.equal(groupOf(nightOfJune3, "bethel").status, "in-use");
  assert.deepEqual(groupOf(nightOfJune3, "bethel").stays.map((stay) => stay.booking.id), ["b"]);
});

test("two groups in one building is shared, not a conflict", () => {
  const groupA = { id: "a", startDate: "2026-06-01", endDate: "2026-06-03", rentalFormDetails: { lodgingBethel: "3", lodgingBethelUpperRoom1: "3" } };
  const groupB = { id: "b", startDate: "2026-06-02", endDate: "2026-06-04", rentalFormDetails: { lodgingBethel: "4", lodgingBethelUpperRoom2: "4" } };
  const result = groupOf(describeLodgingAvailability([groupA, groupB], "2026-06-01", "2026-06-04"), "bethel");
  assert.equal(result.status, "shared");
  assert.deepEqual(result.conflicts, []);
  assert.deepEqual(result.notes, []);
});

test("two groups in the same room on the same night is a conflict", () => {
  const groupA = { id: "a", organizationName: "A", startDate: "2026-06-01", endDate: "2026-06-03", rentalFormDetails: { lodgingBethel: "3", lodgingBethelUpperRoom1: "3" } };
  const groupB = { id: "b", organizationName: "B", startDate: "2026-06-02", endDate: "2026-06-04", rentalFormDetails: { lodgingBethel: "2", lodgingBethelUpperRoom1: "2" } };
  const result = groupOf(describeLodgingAvailability([groupA, groupB], "2026-06-01", "2026-06-04"), "bethel");
  assert.equal(result.status, "conflict");
  assert.equal(result.conflicts[0].roomLabel, "Upper Floor Room 1");
  assert.deepEqual(result.conflicts[0].nights, ["2026-06-02"]);
});

test("missing room detail is reported as a limitation, not a conflict", () => {
  const groupA = { id: "a", organizationName: "A", startDate: "2026-06-01", endDate: "2026-06-03", buildingsRooms: "Guest House" };
  const groupB = { id: "b", organizationName: "B", startDate: "2026-06-01", endDate: "2026-06-03", buildingsRooms: "Guest House" };
  const result = groupOf(describeLodgingAvailability([groupA, groupB], "2026-06-01", "2026-06-03"), "guest-house");
  assert.equal(result.status, "shared");
  assert.equal(result.conflicts.length, 0);
  assert.match(result.notes[0], /room detail is not recorded/);
});

test("known counts above the recorded capacity are noted", () => {
  const groupA = { id: "a", startDate: "2026-06-01", endDate: "2026-06-02", rentalFormDetails: { lodgingCapernaum: "4" } };
  const groupB = { id: "b", startDate: "2026-06-01", endDate: "2026-06-02", rentalFormDetails: { lodgingCapernaum: "3" } };
  const result = groupOf(describeLodgingAvailability([groupA, groupB], "2026-06-01", "2026-06-02"), "capernaum");
  assert.ok(result.notes.some((note) => /above its recorded capacity of 5/.test(note)));
});

test("generic Hebron text lands in the Hebron group without guessing the area", () => {
  const assignments = getBookingLodgingAssignments({ buildingsRooms: "Hebron" });
  assert.equal(assignments.length, 1);
  assert.equal(assignments[0].calendarGroup, "hebron");
  assert.match(assignments[0].label, /not specified/);
});

/* ---------------- Hosting occupancy and allocation clashes ---------------- */

const room1 = (id, extra = {}) => ({
  id,
  sourceType: "Staff Booking",
  status: "Confirmed",
  startDate: "2027-06-01",
  endDate: "2027-06-03",
  rentalFormDetails: { housingSavedAt: "x", lodgingBethel: "3", lodgingBethelUpperRoom1: "3" },
  ...extra,
});
const hostingInRoom1 = room1("h1", { organizationName: "Host: Fictional Board", retreatType: "Hosting" });
const bookingInRoom1 = room1("b1", { organizationName: "Fictional Church" });

test("hidden hosting in a room blocks a booking for that room, and the other way round", () => {
  const [clash] = findLodgingConflicts(bookingInRoom1, [hostingInRoom1]);
  assert.equal(clash.certain, true);
  assert.equal(clash.record.id, "h1");
  assert.deepEqual(clash.nights, ["2027-06-01", "2027-06-02"]);
  assert.match(describeLodgingConflict(clash), /^Unavailable — Hosting: Host: Fictional Board \(Bethel Upper Floor Room 1, 2 nights from 2027-06-01\)$/);

  const [reverse] = findLodgingConflicts(hostingInRoom1, [bookingInRoom1]);
  assert.equal(reverse.record.id, "b1");
  assert.match(describeLodgingConflict(reverse), /^Unavailable — Fictional Church/);

  const bethel = describeLodgingAvailability([bookingInRoom1, hostingInRoom1], "2027-06-01", "2027-06-03").find((group) => group.id === "bethel");
  assert.equal(bethel.status, "conflict");
});

test("hosting without lodging, cancelled hosting and checkout day block nothing", () => {
  const noLodging = { ...hostingInRoom1, id: "h2", rentalFormDetails: {} , buildingsRooms: "" };
  assert.deepEqual(findLodgingConflicts(bookingInRoom1, [noLodging]), []);
  assert.deepEqual(findLodgingConflicts(bookingInRoom1, [{ ...hostingInRoom1, status: "Cancelled" }]), []);
  // Arriving the day hosting leaves: no shared night.
  const nextGroup = room1("b2", { startDate: "2027-06-03", endDate: "2027-06-05" });
  assert.deepEqual(findLodgingConflicts(nextGroup, [hostingInRoom1]), []);
  // A record never clashes with itself, and undated records hold nothing.
  assert.deepEqual(findLodgingConflicts(hostingInRoom1, [hostingInRoom1]), []);
  assert.deepEqual(findLodgingConflicts({ ...bookingInRoom1, startDate: "" }, [hostingInRoom1]), []);
});

test("a different room in the same building is fine; missing room detail is a possible clash", () => {
  const room2 = room1("b3", { rentalFormDetails: { housingSavedAt: "x", lodgingBethel: "4", lodgingBethelUpperRoom2: "4" } });
  assert.deepEqual(findLodgingConflicts(room2, [hostingInRoom1]), []);
  const noRoomDetail = room1("b4", { rentalFormDetails: { housingSavedAt: "x", lodgingBethel: "4" } });
  const [possible] = findLodgingConflicts(noRoomDetail, [hostingInRoom1]);
  assert.equal(possible.certain, false);
  assert.match(describeLodgingConflict(possible), /^Possible clash — Hosting:/);
});

/* ---------------- Capacity overflows ---------------- */

const stay = (id, organizationName, details, extra = {}) => ({
  id, organizationName, sourceType: "Staff Booking", status: "Confirmed", startDate: "2027-06-01", endDate: "2027-06-03",
  rentalFormDetails: { housingSavedAt: "x", ...details }, ...extra,
});

test("two groups that together pass a building's capacity are flagged on the shared nights", () => {
  const mine = stay("a", "Fictional Church", { lodgingBethel: "50" });
  const other = stay("b", "Fictional Youth", { lodgingBethel: "30" }, { startDate: "2027-06-02", endDate: "2027-06-04" });
  const [overflow] = findCapacityOverflows(mine, [other]);
  assert.deepEqual(overflow.nights, ["2027-06-02"]);
  assert.equal(overflow.peak, 80);
  assert.deepEqual(overflow.records.map((r) => r.id), ["b"]);
  assert.equal(describeCapacityOverflow(overflow), "Over capacity — Bethel: 80 guests, capacity 70 (night of 2027-06-02, shared with Fictional Youth)");
  assert.deepEqual(getLodgingSaveWarnings(mine, [other]), [describeCapacityOverflow(overflow)]);
});

test("one group alone over capacity is flagged; a range capacity uses its upper number", () => {
  const [alone] = findCapacityOverflows(stay("a", "Big Group", { lodgingGuestHouse: "13" }), []);
  assert.equal(alone.capacity, "9–12");
  assert.deepEqual(alone.records, []);
  assert.match(describeCapacityOverflow(alone), /^Over capacity — Guest House: 13 guests, capacity 9–12 \(2 nights from 2027-06-01\)$/);
  assert.deepEqual(findCapacityOverflows(stay("a", "Fits", { lodgingGuestHouse: "12" }), []), []);
});

test("at capacity, no capacity, unknown counts, cancelled records and checkout day are not overflows", () => {
  const mine = stay("a", "Fictional Church", { lodgingBethel: "40" });
  assert.deepEqual(findCapacityOverflows(mine, [stay("b", "Exact", { lodgingBethel: "30" })]), []);
  assert.deepEqual(findCapacityOverflows(stay("c", "Campers", { lodgingCamping: "500" }), []), []);
  assert.deepEqual(findCapacityOverflows(mine, [stay("d", "Unknown", {}, { buildingsRooms: "Bethel", rentalFormDetails: {} })]), []);
  assert.deepEqual(findCapacityOverflows(mine, [stay("e", "Gone", { lodgingBethel: "40" }, { status: "Cancelled" })]), []);
  // Checkout day holds no night.
  assert.deepEqual(findCapacityOverflows(mine, [stay("f", "Next", { lodgingBethel: "40" }, { startDate: "2027-06-03", endDate: "2027-06-05" })]), []);
});

// Saves Housing with these counts, as the Housing tab does.
const saveHousing = (booking, lodging) =>
  withHousingGuestCount(booking, {
    ...booking,
    rentalFormDetails: { ...booking.rentalFormDetails, housingSavedAt: "2026-12-17", housingUsage: {}, ...lodging },
  });

test("housing more guests than recorded raises the guest count everywhere", () => {
  const booking = { sourceType: "Staff Booking", attendeeCount: "4", rentalFormDetails: { actualAdultGuests: "4" } };
  const saved = saveHousing(booking, { lodgingBethel: "6", lodgingDothan: "4" });
  assert.equal(saved.attendeeCount, "10");
  assert.equal(saved.groupSize, "10");
  assert.equal(saved.rentalFormDetails.actualAdultGuests, "10");
  assert.equal(getGuestCount(saved).value, 10);
  assert.equal(getGuestInfo(saved).value, 10);
  assert.ok(saved.rentalFormDetails.staffEditedFields.attendeeCount, "a re-import must not undo it");

  // A total left behind by an older edit is repaired too.
  assert.equal(saveHousing({ ...saved, attendeeCount: "4" }, {}).attendeeCount, "10");

  // It matched housing, so it also follows housing back down.
  assert.equal(getGuestCount(saveHousing(saved, { lodgingBethel: "5" })).value, 9);
  // A building with an unknown count could hold the rest.
  assert.equal(saveHousing(saved, { lodgingBethel: "", housingUsage: { lodgingBethel: true } }).attendeeCount, "10");
  assert.equal(saveHousing(saved, { lodgingBethel: "", lodgingDothan: "" }).attendeeCount, "10");
});

test("partly assigned housing never lowers the guest count", () => {
  const booking = { attendeeCount: "40", rentalFormDetails: { approxTotalGuests: "40" } };
  const saved = saveHousing(booking, { lodgingBethel: "10" });
  assert.equal(saved.attendeeCount, "40");
  assert.equal("actualAdultGuests" in saved.rentalFormDetails, false);

  assert.equal(getUnassignedGuestCount(saved), 30);
  assert.equal(getUnassignedGuestCount(booking), 0, "nothing assigned is said in words");
  assert.equal(getUnassignedGuestCount(saveHousing(booking, { lodgingBethel: "10", housingUsage: { lodgingDothan: true } })), 0);
});

test("recorded children are kept when housing changes the guest count", () => {
  const booking = {
    attendeeCount: "7",
    rentalFormDetails: { actualAdultGuests: "4", actualChildrenUnder3: "1", actualChildren3to17: "2" },
  };
  const saved = saveHousing(booking, { lodgingBethel: "10" });
  assert.equal(saved.rentalFormDetails.actualAdultGuests, "7");
  assert.equal(getGuestCount(saved).value, 10);
  // Fewer housed than children recorded: left for staff to correct.
  assert.equal(saveHousing(saved, { lodgingBethel: "2" }).attendeeCount, "10");
});

test("housing updates imported and hosting guest counts", () => {
  const master = {
    sourceType: "Master 2027",
    attendeeCount: "8",
    rentalFormDetails: { importedGuestCountKind: "estimated", approxTotalGuests: "8" },
  };
  const saved = saveHousing(master, { lodgingBethel: "10" });
  assert.equal(getGuestCount(saved).value, 10);
  assert.equal(saved.rentalFormDetails.approxTotalGuests, "10");

  const host = saveHousing({ organizationName: "HOST: Board", attendeeCount: "2", rentalFormDetails: {} }, { lodgingBethel: "3" });
  assert.equal(host.attendeeCount, "3");
  assert.equal("actualAdultGuests" in host.rentalFormDetails, false);
});

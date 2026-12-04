import test from "node:test";
import assert from "node:assert/strict";

import {
  findCapacityOverflows,
  findLodgingConflicts,
  getBookingCalendarGroups,
  getBookingLodgingAssignments,
  getBookingLodgingDisplayText,
  getLodgingSaveValues,
  getLodgingSaveWarnings,
  getUnknownCountMarks,
  hasLodgingRoomDetail,
  LODGING_NOT_KNOWN_LABEL,
} from "../src/utils/lodgingUtils.js";

// A booking as Create Booking saves it, from the form values typed.
function savedFromForm(formData, existing = null, extra = {}) {
  const { summary, housingUsage } = getLodgingSaveValues(formData, existing);
  return {
    id: extra.id || "new",
    sourceType: "Staff Booking",
    status: "Confirmed",
    organizationName: extra.name || "Fictional Group",
    startDate: "2027-06-01",
    endDate: "2027-06-03",
    buildingsRooms: summary,
    roomName: summary || "Unassigned",
    rentalFormDetails: {
      ...(existing?.rentalFormDetails || {}),
      ...formData,
      ...(housingUsage ? { housingUsage } : {}),
      lodgingCountUnknown: undefined,
    },
  };
}

test("used, number unknown: saved as a used building with no count, everywhere reads it", () => {
  const booking = savedFromForm({ lodgingDothan: "", lodgingCountUnknown: { lodgingDothan: true } });

  assert.equal(booking.buildingsRooms, "Dothan: count unknown");
  assert.equal(booking.rentalFormDetails.housingUsage.lodgingDothan, true);
  const [assignment] = getBookingLodgingAssignments(booking);
  assert.equal(assignment.label, "Dothan");
  assert.equal(assignment.count, null);
  assert.ok(getBookingCalendarGroups(booking).length === 1, "shows on the building's calendar row");
  assert.equal(getBookingLodgingDisplayText(booking), "Dothan: count unknown");
  // Reopening the form shows the same mark.
  assert.deepEqual(getUnknownCountMarks(booking.rentalFormDetails), { lodgingDothan: true });
});

test("an unknown number warns of a possible clash but never invents a capacity overflow", () => {
  const unknown = savedFromForm({ lodgingDothan: "", lodgingCountUnknown: { lodgingDothan: true } });
  const other = savedFromForm({ lodgingDothan: "21" }, null, { id: "other", name: "Other Group" });

  const clashes = findLodgingConflicts(unknown, [other]);
  assert.equal(clashes.length, 1);
  assert.equal(clashes[0].certain, false, "a possible clash, room detail missing");
  assert.deepEqual(findCapacityOverflows(unknown, [other]), []);
  assert.deepEqual(getLodgingSaveWarnings(unknown, [other]), [], "no save prompt for an uncertain clash");
});

test("typing a number after marking unknown replaces the mark with the count", () => {
  const first = savedFromForm({ lodgingDothan: "", lodgingCountUnknown: { lodgingDothan: true } });
  const edited = savedFromForm({ lodgingDothan: "12", lodgingCountUnknown: { lodgingDothan: false } }, first);
  assert.equal(edited.buildingsRooms, "Dothan: 12");
  assert.deepEqual(getUnknownCountMarks(edited.rentalFormDetails), {});
});

test("turning the mark off stops using the building", () => {
  const first = savedFromForm({ lodgingDothan: "", lodgingCountUnknown: { lodgingDothan: true } });
  const edited = savedFromForm({ lodgingDothan: "", lodgingCountUnknown: { lodgingDothan: false } }, first);
  assert.equal(edited.rentalFormDetails.housingUsage.lodgingDothan, false);
  assert.deepEqual(getBookingLodgingAssignments(edited), []);
});

test("Housing tab marks are left alone when the form doesn't touch that building", () => {
  const existing = {
    rentalFormDetails: { lodgingBethel: "30", housingUsage: { lodgingBethel: true, lodgingDothan: true } },
  };
  const form = { lodgingBethel: "30", lodgingDothan: "", lodgingCountUnknown: getUnknownCountMarks(existing.rentalFormDetails) };
  const { housingUsage } = getLodgingSaveValues(form, existing);
  assert.deepEqual(housingUsage, { lodgingBethel: true, lodgingDothan: true });
});

test("callers without the marks (the imported-booking edit form) keep the old rule", () => {
  assert.equal(getLodgingSaveValues({ lodgingBethel: "5" }, null).housingUsage, null);
  const existing = { rentalFormDetails: { lodgingBethel: "5", housingUsage: { lodgingBethel: true } } };
  assert.deepEqual(getLodgingSaveValues({ lodgingBethel: "" }, existing).housingUsage, { lodgingBethel: false });
});

test("lodging not known yet reads as that, not as Unassigned, and holds no building", () => {
  const unknown = savedFromForm({ lodgingUnknown: true, lodgingCountUnknown: {} });
  assert.equal(unknown.buildingsRooms, "");
  assert.deepEqual(getBookingLodgingAssignments(unknown), []);
  assert.equal(getBookingLodgingDisplayText(unknown), LODGING_NOT_KNOWN_LABEL);

  const blank = savedFromForm({ lodgingCountUnknown: {} });
  assert.equal(getBookingLodgingDisplayText(blank), "Unassigned");

  // Lodging assigned later (Housing tab) wins over the old flag.
  const assignedLater = { ...unknown, buildingsRooms: "Bethel: 20", rentalFormDetails: { ...unknown.rentalFormDetails, lodgingBethel: "20", housingSavedAt: "x" } };
  assert.equal(getBookingLodgingDisplayText(assignedLater), "Bethel: 20");
});

test("room detail from the Housing tab is detected", () => {
  assert.equal(hasLodgingRoomDetail({ lodgingBethel: "4" }), false);
  assert.equal(hasLodgingRoomDetail({ lodgingBethelUpperRoom1: "4" }), true);
  assert.equal(hasLodgingRoomDetail(undefined), false);
});

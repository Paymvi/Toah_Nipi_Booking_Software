import test from "node:test";
import assert from "node:assert/strict";

import {
  applyLodgingChange,
  buildImportedBookingSave,
  createImportedBookingFormState,
} from "../src/utils/importedBookingForm.js";

const NOW = "2026-12-04T12:00:00.000Z";
const imported = () => ({
  id: "b2",
  sourceType: "Master",
  sourceSheet: "Master 2026",
  status: "Confirmed",
  waitlist: "No",
  organizationName: "Grace Fellowship Youth",
  contactName: "Ava Lee",
  startDate: "2027-03-05",
  endDate: "2027-03-07",
  roomName: "Bethel",
  buildingsRooms: "Bethel 20",
  activities: "Hike Saturday",
  linenSets: "Yes - 40",
  submittedAt: "2026-01-10T12:00:00.000Z",
  rentalFormDetails: { mealNotes: "late dinner" },
});

test("saving an untouched imported booking adds no booking form fields", () => {
  const booking = imported();
  const saved = buildImportedBookingSave(booking, createImportedBookingFormState(booking), NOW);
  const added = Object.keys(saved.rentalFormDetails).filter(
    (key) => !(key in booking.rentalFormDetails) && !key.startsWith("secondaryContact")
  );
  assert.deepEqual(added, ["staffEditedFields"]);
  assert.equal(saved.activities, "Hike Saturday");
  assert.equal(saved.linenSets, "Yes - 40");
  assert.equal(saved.submittedAt, booking.submittedAt);
  assert.equal(saved.rentalFormDetails.linenOption, undefined);
});

test("building counts rewrite the room text and keep the sheet text as a note", () => {
  const booking = { ...imported(), roomName: "Unassigned" };
  let form = createImportedBookingFormState(booking);
  form = applyLodgingChange(form, booking, "lodgingDothan", "12");
  assert.match(form.buildingsRooms, /Dothan/);
  assert.equal(form.roomName, form.buildingsRooms);

  const saved = buildImportedBookingSave(booking, form, NOW);
  assert.equal(saved.rentalFormDetails.lodgingDothan, "12");
  assert.equal(saved.rentalFormDetails.importedLodgingText, "Bethel 20");
  assert.equal(saved.rentalFormDetails.staffEditedFields.lodgingDothan, NOW);
});

test("a hand-set room label stays when counts change", () => {
  const booking = imported();
  const form = applyLodgingChange(createImportedBookingFormState(booking), booking, "lodgingDothan", "12");
  assert.equal(form.roomName, "Bethel");
});

test("linen fields rewrite the Linen Sets text and save the full-set count in details", () => {
  const booking = imported();
  let form = createImportedBookingFormState(booking);
  form = applyLodgingChange(form, booking, "linenOption", "All");
  form = applyLodgingChange(form, booking, "linenSets", "40");
  assert.equal(form.linenSets, "All - 40 full set(s)");

  const saved = buildImportedBookingSave(booking, form, NOW);
  assert.equal(saved.linenSets, "All - 40 full set(s)");
  assert.equal(saved.rentalFormDetails.linenSets, "40");
  assert.equal(saved.rentalFormDetails.linenOption, "All");
});

test("activity rows save to details and leave the sheet's activities text alone", () => {
  const booking = imported();
  const form = {
    ...createImportedBookingFormState(booking),
    activityRows: [{ date: "2027-03-06", time: "10:00", activity: "Archery" }, { date: "", time: "", activity: "" }],
  };
  const saved = buildImportedBookingSave(booking, form, NOW);
  assert.deepEqual(saved.rentalFormDetails.activities, [{ date: "2027-03-06", time: "10:00", activity: "Archery" }]);
  assert.equal(saved.activities, "Hike Saturday");
});

test("a changed inquiry date sets submittedAt and is kept on re-import", () => {
  const booking = imported();
  const form = { ...createImportedBookingFormState(booking), inquiryDate: "2026-02-01" };
  const saved = buildImportedBookingSave(booking, form, NOW);
  assert.equal(saved.submittedAt, "2026-02-01T12:00:00.000Z");
  assert.equal(saved.rentalFormDetails.inquiryDate, "2026-02-01");
  assert.equal(saved.rentalFormDetails.staffEditedFields.inquiryDate, NOW);
});

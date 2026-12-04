/*
  The fields a booking needs before it can be created. Create Booking's
  validation, its "still needed" list and the Draft Bookings view all use
  this one list, so a draft is "ready" exactly when the form would accept it.
  Format checks (phone digits, times, day-camper numbers) stay in the form's
  validation; they apply to values that were entered, not to missing ones.
*/

const hasText = (value) => String(value ?? "").trim() !== "";

export const REQUIRED_BOOKING_FIELDS = Object.freeze([
  { key: "organizationName", label: "Guest Group Name", isSet: (form) => hasText(form.organizationName) },
  { key: "contactName", label: "Primary Contact", isSet: (form) => hasText(form.contactName) },
  { key: "retreatType", label: "Retreat Type", isSet: (form) => hasText(form.retreatType) },
  { key: "startDate", label: "Arrival date", isSet: (form) => hasText(form.startDate) },
  { key: "endDate", label: "Departure date", isSet: (form) => hasText(form.endDate) },
  {
    key: "guestCount",
    label: "Guest count",
    isSet: (form) =>
      ["approxTotalGuests", "approxAdultGuests", "approxChildrenUnder3", "approxChildren3to17"].some(
        (key) => hasText(form[key])
      ),
  },
]);

export function getMissingBookingFields(form = {}) {
  return REQUIRED_BOOKING_FIELDS.filter((field) => !field.isSet(form || {}));
}

// What the Draft Bookings list shows for one draft ({ id, form, updatedAt }).
export function getDraftSummary(draft) {
  const form = draft?.form || {};
  const missing = getMissingBookingFields(form);
  return {
    id: draft?.id,
    name: String(form.organizationName ?? "").trim(),
    contactName: String(form.contactName ?? "").trim(),
    email: String(form.email ?? "").trim(),
    startDate: form.startDate || "",
    endDate: form.endDate || "",
    updatedAt: draft?.updatedAt || "",
    missing,
    completed: REQUIRED_BOOKING_FIELDS.length - missing.length,
    total: REQUIRED_BOOKING_FIELDS.length,
    isReady: missing.length === 0,
  };
}

export const DRAFT_FILTERS = Object.freeze([
  { value: "all", label: "All drafts" },
  { value: "needs", label: "Needs information" },
  { value: "ready", label: "Ready to complete" },
]);

// Newest change first; search matches group, contact or email.
export function filterDraftSummaries(summaries, { query = "", filter = "all" } = {}) {
  const needle = query.trim().toLowerCase();
  return summaries
    .filter((summary) => filter !== "ready" || summary.isReady)
    .filter((summary) => filter !== "needs" || !summary.isReady)
    .filter(
      (summary) =>
        !needle ||
        [summary.name, summary.contactName, summary.email].some((text) => text.toLowerCase().includes(needle))
    )
    .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
}

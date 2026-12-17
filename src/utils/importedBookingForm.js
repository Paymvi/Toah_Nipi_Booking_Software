/*
  The Edit form for imported bookings (Master sheet / older public form).
  It shows the Create Booking form's sections plus the older spreadsheet
  columns. Fields the Create Booking form keeps in rentalFormDetails are
  written only when changed, so saving an untouched record adds nothing,
  and every change is marked as a staff edit so a Master re-import keeps it.
*/
import { LODGING_BUILDINGS } from "../constants/lodgingConstants.js";
import {
  applyBookingClassification,
  getBookingClassificationValue,
} from "./bookingClassification.js";
import { getBookingDetails, mirrorTopLevelIntoDetails, recordStaffEdits } from "./bookingFields.js";
import { getBookingInquiryDateValue, getMealScheduleBounds, getMealTotals } from "./dateUtils.js";
import {
  buildLinenSummary,
  getLegacyLodgingText,
  getLodgingSaveValues,
  getUnknownCountMarks,
} from "./lodgingUtils.js";
import { isHousingAuthoritative } from "./masterImportMerge.js";
import { keepUneditedCell, toSingleLine } from "./contactCells.js";
import { getSecondaryContact } from "./secondaryContact.js";
import { buildFoodAllergiesText, getFilledAllergies, getSavedAllergies } from "./allergyText.js";

const LODGING_FIELDS = LODGING_BUILDINGS.map((building) => building.field);

// Text fields saved in rentalFormDetails, by Create Booking form name.
const DETAIL_FIELDS = [
  "mailingAddress", "arrivalTime", "departureTime",
  "approxAdultGuests", "approxChildrenUnder3", "approxChildren3to17",
  "minimumGuarantee", "maximumGuarantee",
  "actualAdultGuests", "actualChildrenUnder3", "actualChildren3to17",
  "ethnicBreakdown", "dayCamperCount", "dayCamperMeals",
  "adultRateQuoted", "childRateQuoted", "depositAmount", "paymentMethod",
  "breakfastTime", "lunchTime", "dinnerTime",
  "allergyNotes", "mealNotes", "activityNotes", "facilityNotes",
  ...LODGING_FIELDS, "linenOption", "linenFullSets", "linenPieces",
];

// Detail fields that also have a top-level column, saved there too.
const DETAIL_COLUMNS = {
  mailingAddress: "inquiryAddress",
  minimumGuarantee: "minPayingGuests",
  maximumGuarantee: "maxPayingGuests",
  adultRateQuoted: "guestRate",
  depositAmount: "deposit",
};

// The top-level linenSets column is text; the full-set count is details.linenSets.
const DETAIL_KEYS = { linenFullSets: "linenSets" };
const detailKey = (field) => DETAIL_KEYS[field] || field;

const DETAIL_DEFAULTS = { linenOption: "No" };

// Top-level fields this form edits; changes are recorded for re-imports.
const TRACKED_TOP_LEVEL_FIELDS = [
  "organizationName", "contactName", "email", "phone",
  "startDate", "endDate", "desiredDatesText",
  "attendeeCount", "retreatType", "status", "waitlist",
  "roomName", "buildingsRooms",
  "meals", "foodAllergies", "needToKnow", "linenSets", "activities",
  "persons", "nights", "mealCount", "camperDays",
  "usageFee", "lodgingCost", "foodCost", "miscCost",
  "notes",
  ...Object.values(DETAIL_COLUMNS),
];

const EMPTY_ACTIVITY = { date: "", time: "", activity: "" };
const EMPTY_FACILITY = { date: "", time: "", task: "", assignedTo: "", notes: "" };

function getDetailValues(booking) {
  const details = getBookingDetails(booking);
  return Object.fromEntries(
    DETAIL_FIELDS.map((field) => {
      const column = DETAIL_COLUMNS[field];
      const value = (column && booking[column]) || details[detailKey(field)] || DETAIL_DEFAULTS[field] || "";
      return [field, String(value)];
    })
  );
}

function getSavedMealSchedule(booking) {
  const schedule = getBookingDetails(booking).mealSchedule;
  return schedule && typeof schedule === "object" && !Array.isArray(schedule) ? schedule : {};
}

// Ticked meals only, so ticking and unticking a box is not a change.
function getTickedMeals(mealSchedule) {
  return Object.entries(mealSchedule || {})
    .flatMap(([date, meals]) =>
      Object.entries(meals || {})
        .filter(([, ticked]) => ticked)
        .map(([meal]) => `${date}:${meal}`)
    )
    .sort()
    .join(",");
}

function getSavedRows(booking, key, emptyRow) {
  const rows = getBookingDetails(booking)[key] ?? booking[key];
  return Array.isArray(rows) && rows.length > 0 ? rows : [emptyRow];
}

// Rows with something typed in them, trimmed; empty rows are not saved.
function getFilledRows(rows, emptyRow) {
  return rows
    .map((row) =>
      Object.fromEntries(Object.keys(emptyRow).map((key) => [key, String(row[key] || "").trim()]))
    )
    .filter((row) => Object.values(row).some(Boolean));
}

const sameRows = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Create Booking's rule: the room label follows the lodging summary unless it was set by hand.
function roomFollowsLodging(booking) {
  return isHousingAuthoritative(booking) || !booking.roomName || booking.roomName === "Unassigned";
}

function getLodgingValues(formData) {
  return {
    ...Object.fromEntries(LODGING_FIELDS.map((field) => [field, formData[field]])),
    lodgingCountUnknown: formData.lodgingCountUnknown || {},
  };
}

// Buildings / Rooms (and the room label, when it follows lodging) from the form's lodging.
function withLodgingSummary(nextData, booking) {
  const summary = getLodgingSaveValues(getLodgingValues(nextData), booking).summary;
  nextData.buildingsRooms = summary;
  if (roomFollowsLodging(booking)) nextData.roomName = summary;
  return nextData;
}

export function createImportedBookingFormState(booking) {
  const secondaryContact = getSecondaryContact(booking);
  const blank = (value, placeholder) => (value === placeholder ? "" : toSingleLine(value));

  return {
    ...getDetailValues(booking),
    ...Object.fromEntries(
      Object.entries(secondaryContact).map(([field, value]) => [field, toSingleLine(value)])
    ),

    organizationName: booking.organizationName || "",
    contactName: blank(booking.contactName, "No contact name"),
    email: blank(booking.email, "No email provided"),
    phone: blank(booking.phone, "No phone provided"),
    retreatType: booking.retreatType || "",
    startDate: booking.startDate || "",
    endDate: booking.endDate || "",
    desiredDatesText: booking.desiredDatesText || "",

    attendeeCount: booking.attendeeCount || "",
    nights: booking.nights || "",
    mealCount: booking.mealCount || "",
    inquiryDate: getBookingInquiryDateValue(booking),

    mealSchedule: getSavedMealSchedule(booking),
    allergies: getSavedAllergies(booking),
    activityRows: getSavedRows(booking, "activities", EMPTY_ACTIVITY),
    facilities: getSavedRows(booking, "facilities", EMPTY_FACILITY),

    classification: getBookingClassificationValue(booking),
    notes: booking.notes || "",

    // The two "don't know yet" lodging choices, as on the Create Booking form.
    lodgingUnknown: getBookingDetails(booking).lodgingUnknown === true,
    lodgingCountUnknown: getUnknownCountMarks(getBookingDetails(booking)),

    // Older spreadsheet columns.
    roomName: blank(booking.roomName, "Unassigned"),
    buildingsRooms: booking.buildingsRooms || "",
    linenSets: booking.linenSets || "",
    meals: booking.meals || "",
    foodAllergies: booking.foodAllergies || "",
    activities: typeof booking.activities === "string" ? booking.activities : "",
    needToKnow: booking.needToKnow || "",
    persons: booking.persons || "",
    camperDays: booking.camperDays || "",
    usageFee: booking.usageFee || "",
    lodgingCost: booking.lodgingCost || "",
    foodCost: booking.foodCost || "",
    miscCost: booking.miscCost || "",
  };
}

// The allergy list and its notes rewrite Food Allergies, as on the Create Booking form.
export function applyAllergyChange(formData, changes) {
  const nextData = { ...formData, ...changes };
  return { ...nextData, foodAllergies: buildFoodAllergiesText(formData, nextData) };
}

/*
  Building counts and linens rewrite the Buildings / Rooms, Assigned Room
  and Linen Sets text the way the Create Booking form writes them.
  name uses the Create Booking form's names (linenSets = full sets).
*/
export function applyLodgingChange(formData, booking, name, value) {
  const field = name === "linenSets" ? "linenFullSets" : name;
  const nextData = { ...formData, [field]: value };

  if (LODGING_FIELDS.includes(field)) {
    // Typing a number means the number is known now.
    if (Number(value) > 0 && formData.lodgingCountUnknown?.[field]) {
      nextData.lodgingCountUnknown = { ...formData.lodgingCountUnknown, [field]: false };
    }
    withLodgingSummary(nextData, booking);
  } else {
    nextData.linenSets = buildLinenSummary(
      nextData.linenOption,
      nextData.linenFullSets,
      nextData.linenPieces
    );
  }

  return nextData;
}

// "Staying here, but number unknown?" on one building: an unknown number replaces a typed one.
export function applyUnknownCountToggle(formData, booking, field) {
  const turningOn = !formData.lodgingCountUnknown?.[field];
  return withLodgingSummary(
    {
      ...formData,
      ...(turningOn ? { [field]: "" } : {}),
      lodgingCountUnknown: { ...(formData.lodgingCountUnknown || {}), [field]: turningOn },
    },
    booking
  );
}

/*
  "Lodging not known yet?": clears every building and the room text, so the
  sheet's old text can't keep naming a building. The text is kept as a note
  on save (importedLodgingText), as for any lodging edit.
*/
export function applyLodgingUnknownToggle(formData) {
  if (formData.lodgingUnknown) return { ...formData, lodgingUnknown: false };
  return {
    ...formData,
    ...Object.fromEntries(LODGING_FIELDS.map((field) => [field, ""])),
    lodgingCountUnknown: Object.fromEntries(LODGING_FIELDS.map((field) => [field, false])),
    lodgingUnknown: true,
    buildingsRooms: "",
    roomName: "",
  };
}

export function buildImportedBookingSave(booking, formData, now = new Date().toISOString()) {
  const details = getBookingDetails(booking);
  const text = (field) => String(formData[field] ?? "").trim();
  const savedContact = { ...booking, ...getSecondaryContact(booking) };
  const contactText = (field) => keepUneditedCell(savedContact[field], text(field));

  const savedValues = getDetailValues(booking);
  const changedFields = DETAIL_FIELDS.filter((field) => text(field) !== savedValues[field].trim());
  const detailChanges = Object.fromEntries(changedFields.map((field) => [detailKey(field), text(field)]));
  const columnChanges = Object.fromEntries(
    changedFields
      .filter((field) => DETAIL_COLUMNS[field])
      .map((field) => [DETAIL_COLUMNS[field], text(field)])
  );
  const editedKeys = changedFields.filter((field) => !DETAIL_COLUMNS[field]).map(detailKey);

  if (changedFields.includes("dayCamperCount") || changedFields.includes("dayCamperMeals")) {
    // Same derived totals the Create Booking form stores for reports.
    const servings = Number(formData.dayCamperCount || 0) * Number(formData.dayCamperMeals || 0);
    detailChanges.dayCamperMealServings = servings;
    detailChanges.dayCamperCamperDays = servings * 0.2;
  }

  const savedMarks = getUnknownCountMarks(details);
  const marksChanged = LODGING_FIELDS.some(
    (field) => Boolean(formData.lodgingCountUnknown?.[field]) !== Boolean(savedMarks[field])
  );
  const lodgingUnknownChanged = Boolean(formData.lodgingUnknown) !== (details.lodgingUnknown === true);
  if (lodgingUnknownChanged) {
    detailChanges.lodgingUnknown = Boolean(formData.lodgingUnknown);
    editedKeys.push("lodgingUnknown");
  }

  const lodgingChanged =
    changedFields.some((field) => LODGING_FIELDS.includes(field)) || marksChanged || lodgingUnknownChanged;
  if (lodgingChanged) {
    const { housingUsage } = getLodgingSaveValues(getLodgingValues(formData), booking);
    if (housingUsage) detailChanges.housingUsage = housingUsage;
    // As on the Housing tab: the first lodging edit keeps the sheet's text as a note.
    const sheetLodgingText = isHousingAuthoritative(booking) ? "" : getLegacyLodgingText(booking);
    if (!details.importedLodgingText && sheetLodgingText) {
      detailChanges.importedLodgingText = sheetLodgingText;
    }
  }

  const inquiryDateChanged = formData.inquiryDate !== getBookingInquiryDateValue(booking);
  if (inquiryDateChanged) {
    detailChanges.inquiryDate = formData.inquiryDate;
    editedKeys.push("inquiryDate");
  }

  const filledAllergies = getFilledAllergies(formData.allergies);
  if (!sameRows(filledAllergies, getFilledAllergies(getSavedAllergies(booking)))) {
    detailChanges.allergies = filledAllergies;
    editedKeys.push("allergies");
  }

  const filledActivities = getFilledRows(formData.activityRows, EMPTY_ACTIVITY);
  if (!sameRows(filledActivities, getFilledRows(getSavedRows(booking, "activities", EMPTY_ACTIVITY), EMPTY_ACTIVITY))) {
    detailChanges.activities = filledActivities;
  }

  const filledFacilities = getFilledRows(formData.facilities, EMPTY_FACILITY);
  const facilitiesChanged = !sameRows(
    filledFacilities,
    getFilledRows(getSavedRows(booking, "facilities", EMPTY_FACILITY), EMPTY_FACILITY)
  );
  if (facilitiesChanged) detailChanges.facilities = filledFacilities;

  // A changed meal grid also sets # Meals, as the Create Booking form does.
  const mealGrid = {
    startDate: formData.startDate,
    endDate: formData.endDate,
    mealSchedule: formData.mealSchedule,
  };
  const mealScheduleChanged =
    getTickedMeals(formData.mealSchedule) !== getTickedMeals(getSavedMealSchedule(booking));
  const mealTotal = String(getMealTotals(mealGrid).total);
  if (mealScheduleChanged) {
    const { firstMeal, lastMeal } = getMealScheduleBounds(mealGrid);
    Object.assign(detailChanges, {
      mealSchedule: formData.mealSchedule,
      numberOfMeals: mealTotal,
      firstMeal,
      lastMeal,
    });
    editedKeys.push("mealSchedule");
  }

  // The Housing tab owns the room text once saved (AUDIT-007), unless the counts here changed it.
  const keepHousingText = isHousingAuthoritative(booking) && !lodgingChanged;

  const updatedBooking = {
    ...booking,
    ...columnChanges,
    ...(facilitiesChanged ? { facilities: filledFacilities } : {}),
    ...(inquiryDateChanged && formData.inquiryDate
      ? { submittedAt: `${formData.inquiryDate}T12:00:00.000Z` }
      : {}),

    organizationName: text("organizationName") || "Unnamed Organization",
    contactName: contactText("contactName"),
    name: contactText("contactName"),
    email: contactText("email"),
    phone: contactText("phone"),

    rentalFormDetails: {
      ...details,
      secondaryContactName: contactText("secondaryContactName"),
      secondaryContactPhone: contactText("secondaryContactPhone"),
      secondaryContactEmail: contactText("secondaryContactEmail"),
      ...detailChanges,
    },

    startDate: formData.startDate,
    endDate: formData.endDate,
    desiredDatesText:
      text("desiredDatesText") || [formData.startDate, formData.endDate].filter(Boolean).join(" - "),

    attendeeCount: text("attendeeCount"),
    groupSize: text("attendeeCount"),
    retreatType: text("retreatType"),

    roomName: keepHousingText ? booking.roomName : text("roomName") || "Unassigned",
    buildingsRooms: keepHousingText ? booking.buildingsRooms : text("buildingsRooms"),

    meals: text("meals"),
    foodAllergies: text("foodAllergies"),
    needToKnow: text("needToKnow"),
    linenSets: text("linenSets"),
    activities: text("activities"),

    persons: text("persons"),
    nights: text("nights"),
    mealCount: mealScheduleChanged ? mealTotal : text("mealCount"),
    camperDays: text("camperDays"),

    usageFee: text("usageFee"),
    lodgingCost: text("lodgingCost"),
    foodCost: text("foodCost"),
    miscCost: text("miscCost"),

    notes: text("notes"),
  };

  /*
    Classification replaces the old status dropdowns; status and waitlist
    change only when staff pick a different classification. Then the
    edited fields are recorded and copied into the duplicated detail
    copies Master records carry (AUDIT-003).
  */
  const classifiedBooking = applyBookingClassification(updatedBooking, formData.classification);
  const trackedBooking = recordStaffEdits(booking, classifiedBooking, TRACKED_TOP_LEVEL_FIELDS, {
    forceKeys: editedKeys,
    now,
  });
  return mirrorTopLevelIntoDetails(trackedBooking);
}

import {
  HEBRON_GENERIC_PATTERN,
  LODGING_BUILDINGS,
  LODGING_CALENDAR_GROUPS,
  getLodgingBuildingRooms,
  getLodgingCapacityLimit,
} from "../constants/lodgingConstants.js";
import { getBookingDetails, mirrorTopLevelIntoDetails, recordStaffEdits } from "./bookingFields.js";
import { countsForLodgingOccupancy, isHostRecord, isMasterRecord } from "./bookingClassification.js";
import { isHousingAuthoritative } from "./masterImportMerge.js";
import { getGuestCount, parseWholeCount } from "./mealPlan.js";

/*
  Shared lodging logic (AUDIT-005, AUDIT-007, AUDIT-031, AUDIT-037).

  - One summary builder for Create Booking and the Housing tab.
  - One reader for "which buildings and rooms does this booking use".
    Once the Housing tab has been saved its values are the lodging record;
    imported text is only read for bookings never saved there.
  - Lodging is counted by night: a group leaving on June 3 does not hold
    its building on the night of June 3.
  - Two groups in one building is fine. A conflict is only reported when
    the saved assignments put two groups in the same room on the same
    night. Where room detail is missing the result says so instead.
*/

function toCount(value) {
  const number = Number(String(value ?? "").trim());
  return Number.isFinite(number) && number > 0 ? number : 0;
}

/* ---------------------------------------------------------
   Summary text for the buildings_rooms column
--------------------------------------------------------- */

/*
  One segment per building, separated by "; ":
    Bethel: Upper Floor - Room 1: 3, Room 2: 4 / Middle Floor - Room 3: 2
    Hebron Bunks: Men's Bunks: 10, Women's Bunks: 12
    Camping: Tent: 2, RV: 1
    Guest House: 9
    Dothan: count unknown
  Room or area detail is used only when it adds up to the building total,
  so an edited total is never hidden behind stale room numbers.
*/
export function buildLodgingSummary(values = {}, knownUsage = {}) {
  return LODGING_BUILDINGS.map((building) => {
    const total = toCount(values[building.field]);
    let detailSum = 0;

    const floorParts = (building.floors || [])
      .map((floor) => {
        const roomText = floor.rooms
          .map((room) => {
            const count = toCount(values[room.key]);
            detailSum += count;
            return count ? `${room.label}: ${count}` : "";
          })
          .filter(Boolean)
          .join(", ");
        return roomText ? `${floor.label} - ${roomText}` : "";
      })
      .filter(Boolean);

    const areaParts = (building.areas || [])
      .map((area) => {
        const count = toCount(values[area.key]);
        detailSum += count;
        return count ? `${area.label}: ${count}` : "";
      })
      .filter(Boolean);

    const detail = [floorParts.join(" / "), areaParts.join(", ")].filter(Boolean).join(" / ");

    if (detail && (!total || total === detailSum)) {
      return `${building.label}: ${detail}`;
    }
    if (total) {
      return `${building.label}: ${total}`;
    }
    if (knownUsage[building.field]) {
      return `${building.label}: count unknown`;
    }
    return "";
  })
    .filter(Boolean)
    .join("; ");
}

/* ---------------------------------------------------------
   Reading a booking's lodging
--------------------------------------------------------- */

function normalizeText(value) {
  return String(value ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function textHasAlias(text, alias) {
  return new RegExp(`(^|[^a-z0-9])${escapeRegExp(alias)}([^a-z0-9]|$)`).test(text);
}

// "Bethel: 0" or "Dothan: none" names a building without using it.
function segmentHasAssignment(segment) {
  const text = normalizeText(segment);
  if (!text) return false;
  if (/:\s*(?:0|0\.0+|none|no|n\/a|unassigned|not assigned)\s*$/.test(text)) return false;
  const numeric = text.match(/:\s*(\d+(?:\.\d+)?)\s*$/);
  return numeric ? Number(numeric[1]) > 0 : true;
}

function segmentCount(segment) {
  const match = normalizeText(segment).match(/:\s*(\d+)\s*$/);
  return match ? Number(match[1]) : null;
}

// Imported or free text, for bookings the Housing tab has not taken over.
export function getLegacyLodgingText(booking) {
  return [...new Set(
    [booking?.buildingsRooms, booking?.roomName]
      .map((value) => String(value ?? "").trim())
      .filter((value) => value && !/^(?:unassigned|no room)$/i.test(value))
  )].join("; ");
}

function getStructuredAssignments(booking) {
  const details = getBookingDetails(booking);
  const usage = details.housingUsage && typeof details.housingUsage === "object" ? details.housingUsage : {};

  return LODGING_BUILDINGS.map((building) => {
    const rooms = getLodgingBuildingRooms(building)
      .map((room) => ({
        key: room.key,
        label: `${room.floorLabel} ${room.label}`,
        count: toCount(details[room.key]),
      }))
      .filter((room) => room.count > 0);
    const areas = (building.areas || [])
      .map((area) => ({ key: area.key, label: area.label, count: toCount(details[area.key]) }))
      .filter((area) => area.count > 0);
    const detailTotal = [...rooms, ...areas].reduce((sum, entry) => sum + entry.count, 0);
    const total = toCount(details[building.field]) || detailTotal;

    if (!total && usage[building.field] !== true) return null;

    return {
      buildingId: building.id,
      label: building.label,
      calendarGroup: building.calendarGroup,
      count: total || null,
      rooms,
      areas,
      hasRoomDetail: rooms.length > 0,
      source: "housing",
    };
  }).filter(Boolean);
}

function getTextAssignments(text) {
  const segments = String(text || "")
    .split(/[;\n|]+/)
    .map((segment) => segment.trim())
    .filter(Boolean)
    .filter(segmentHasAssignment);
  const normalizedSegments = segments.map(normalizeText);
  const assignments = [];

  LODGING_BUILDINGS.forEach((building) => {
    const index = normalizedSegments.findIndex((segment) =>
      building.aliases.some((alias) => textHasAlias(segment, alias))
    );
    if (index === -1) return;
    assignments.push({
      buildingId: building.id,
      label: building.label,
      calendarGroup: building.calendarGroup,
      count: segmentCount(segments[index]),
      rooms: [],
      areas: [],
      hasRoomDetail: false,
      source: "text",
    });
  });

  const namesHebronArea = assignments.some((entry) => entry.calendarGroup === "hebron");
  if (!namesHebronArea && normalizedSegments.some((segment) => HEBRON_GENERIC_PATTERN.test(segment))) {
    assignments.push({
      buildingId: "hebron",
      label: "Hebron (area not specified)",
      calendarGroup: "hebron",
      count: null,
      rooms: [],
      areas: [],
      hasRoomDetail: false,
      source: "text",
    });
  }

  return assignments;
}

/*
  Buildings (and rooms, where recorded) a booking uses. After the Housing
  tab has been saved only its values count; otherwise saved counts are
  combined with whatever the imported text names.
*/
export function getBookingLodgingAssignments(booking) {
  const structured = getStructuredAssignments(booking);
  if (isHousingAuthoritative(booking)) return structured;

  const known = new Set(structured.map((entry) => entry.buildingId));
  const fromText = getTextAssignments(getLegacyLodgingText(booking)).filter(
    (entry) => !known.has(entry.buildingId)
  );
  return [...structured, ...fromText];
}

function getAssignedGuestTotal(assignments) {
  return assignments.reduce((sum, entry) => sum + (entry.count || 0), 0);
}

/*
  Guests on a partly housed booking who have no building yet. 0 when that is
  unknown (no guest count, or a building used without a count) or when no
  lodging is assigned at all, which screens already say in words.
*/
export function getUnassignedGuestCount(booking) {
  const assignments = getBookingLodgingAssignments(booking);
  if (!assignments.length || assignments.some((entry) => !entry.count)) return 0;
  return Math.max((getGuestCount(booking).value ?? 0) - getAssignedGuestTotal(assignments), 0);
}

/*
  Carries a Housing tab save into the guest count every other screen reads.

  The count rises whenever more guests are housed than it says. It falls only
  when it matched housing before this save; otherwise fewer housed guests just
  means some are not assigned yet. Housing doesn't record ages, so the
  difference goes to adults and recorded children are kept.
*/
export function withHousingGuestCount(booking, housingRecord) {
  const assignments = getBookingLodgingAssignments(housingRecord);
  const housed = getAssignedGuestTotal(assignments);
  const current = getGuestCount(booking).value ?? 0;
  if (!housed || (housed === current && housed === parseWholeCount(booking.attendeeCount))) return housingRecord;

  const matchedBefore = current === getAssignedGuestTotal(getBookingLodgingAssignments(booking));
  const hasUnknownCount = assignments.some((entry) => !entry.count);
  if (housed < current && (!matchedBefore || hasUnknownCount)) return housingRecord;

  const details = getBookingDetails(housingRecord);
  const counted = { ...housingRecord, attendeeCount: String(housed), groupSize: String(housed) };
  const editedKeys = ["attendeeCount"];

  // Hosting records keep one total, with no age breakdown.
  if (!isHostRecord(booking)) {
    const children = [details.actualChildrenUnder3, details.actualChildren3to17 || details.actualChildrenGuests]
      .map((value) => parseWholeCount(value || 0));
    const adults = housed - children[0] - children[1];
    // Unreadable or too many children: staff have to correct the breakdown themselves.
    if (children.includes(null) || adults < 0) return housingRecord;
    counted.rentalFormDetails = { ...details, actualAdultGuests: String(adults) };
    editedKeys.push("actualAdultGuests");
  }

  const recorded = recordStaffEdits(booking, counted, [], { forceKeys: editedKeys });
  return isMasterRecord(booking) ? mirrorTopLevelIntoDetails(recorded, ["attendeeCount"]) : recorded;
}

export function getBookingCalendarGroups(booking) {
  const groups = new Set(getBookingLodgingAssignments(booking).map((entry) => entry.calendarGroup));
  return LODGING_CALENDAR_GROUPS.filter((group) => groups.has(group.id)).map((group) => group.id);
}

// Text for the Overview and the Housing tab reference note.
export function getBookingLodgingDisplayText(booking) {
  const text = isHousingAuthoritative(booking)
    ? String(booking?.buildingsRooms || "").trim()
    : getLegacyLodgingText(booking);
  // Saved counts with no summary text still name their buildings, as the Lodging Calendar does.
  return (
    text ||
    getBookingLodgingAssignments(booking)
      .map((entry) => (entry.count ? `${entry.label}: ${entry.count}` : entry.label))
      .join("; ") ||
    // Staff said lodging isn't known yet, which is different from never filled in.
    (getBookingDetails(booking).lodgingUnknown === true ? LODGING_NOT_KNOWN_LABEL : "Unassigned")
  );
}

export const LODGING_NOT_KNOWN_LABEL = "Lodging not known yet";

/*
  Booking form marks for "this building is used, number not known yet":
  the Housing tab's used mark (housingUsage) on a building with no count.
*/
export function getUnknownCountMarks(details = {}) {
  const usage = details?.housingUsage && typeof details.housingUsage === "object" ? details.housingUsage : {};
  return Object.fromEntries(
    LODGING_BUILDINGS.filter(({ field }) => usage[field] === true && !toCount(details[field])).map(({ field }) => [field, true])
  );
}

// Room or area counts saved by the Housing tab, which the booking form doesn't show.
export function hasLodgingRoomDetail(details = {}) {
  return LODGING_BUILDINGS.some((building) =>
    [...getLodgingBuildingRooms(building), ...(building.areas || [])].some((entry) => toCount(details?.[entry.key]))
  );
}

/* ---------------------------------------------------------
   Nights and conflicts
--------------------------------------------------------- */

function addDaysToKey(dateKey, days) {
  return new Date(Date.parse(`${dateKey}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
}

function isDateKey(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value || ""));
}

/*
  Nights a stay occupies: arrival up to, not including, departure. A stay
  with no departure date is treated as one night. A same-day visit uses
  no night.
*/
export function getLodgingNights(booking) {
  const start = String(booking?.startDate || "").slice(0, 10);
  const end = String(booking?.endDate || "").slice(0, 10);
  if (!isDateKey(start)) return [];
  if (!isDateKey(end)) return [start];
  const nights = [];
  for (let night = start; night < end && nights.length < 400; night = addDaysToKey(night, 1)) {
    nights.push(night);
  }
  return nights;
}

// Nights covered by a lookup range; a single date means that one night.
export function getRequestedNights(startDate, endDate) {
  if (!isDateKey(startDate)) return [];
  if (!isDateKey(endDate) || endDate <= startDate) return [startDate];
  return getLodgingNights({ startDate, endDate });
}

function sharedNights(firstNights, secondNights) {
  const second = new Set(secondNights);
  return firstNights.filter((night) => second.has(night));
}

/*
  For a date range, describes each Lodging Calendar building group:
    available    nobody stays there
    in-use       one group
    shared       several groups; no room conflict found in the saved rooms
    conflict     two groups in the same room on the same night
  `notes` explain what could not be checked (missing room detail) and
  nights where known counts exceed the building's recorded capacity.
*/
export function describeLodgingAvailability(bookings, startDate, endDate) {
  const requested = getRequestedNights(startDate, endDate);

  const stays = bookings
    .map((booking) => {
      const nights = sharedNights(getLodgingNights(booking), requested);
      return nights.length
        ? { booking, nights, assignments: getBookingLodgingAssignments(booking) }
        : null;
    })
    .filter(Boolean);

  return LODGING_CALENDAR_GROUPS.map((group) => {
    const groupStays = stays
      .map((stay) => ({
        ...stay,
        assignments: stay.assignments.filter((entry) => entry.calendarGroup === group.id),
      }))
      .filter((stay) => stay.assignments.length > 0);

    const conflicts = [];
    const notes = [];

    for (let first = 0; first < groupStays.length; first += 1) {
      for (let second = first + 1; second < groupStays.length; second += 1) {
        const a = groupStays[first];
        const b = groupStays[second];
        const nights = sharedNights(a.nights, b.nights);
        if (!nights.length) continue;

        a.assignments.forEach((entryA) => {
          const entryB = b.assignments.find((entry) => entry.buildingId === entryA.buildingId);
          if (!entryB) return;

          const roomsB = new Set(entryB.rooms.map((room) => room.key));
          entryA.rooms
            .filter((room) => roomsB.has(room.key))
            .forEach((room) => {
              conflicts.push({
                buildingLabel: entryA.label,
                roomLabel: room.label,
                nights,
                bookings: [a.booking, b.booking],
              });
            });

          const building = LODGING_BUILDINGS.find((item) => item.id === entryA.buildingId);
          const buildingHasRooms = getLodgingBuildingRooms(building).length > 0;
          const missingDetail = buildingHasRooms
            ? !entryA.hasRoomDetail || !entryB.hasRoomDetail
            : !building?.areas;

          if (missingDetail) {
            notes.push(
              `${entryA.label}: ${a.booking.organizationName || "A group"} and ` +
                `${b.booking.organizationName || "another group"} overlap, but room detail is not ` +
                `recorded for both, so a room clash cannot be ruled out.`
            );
          }
        });
      }
    }

    LODGING_BUILDINGS.filter((building) => building.calendarGroup === group.id).forEach((building) => {
      const limit = getLodgingCapacityLimit(building);
      if (!limit) return;
      requested.forEach((night) => {
        const onNight = groupStays.filter((stay) => stay.nights.includes(night));
        const entries = onNight
          .map((stay) => stay.assignments.find((entry) => entry.buildingId === building.id))
          .filter(Boolean);
        if (entries.length < 2 || entries.some((entry) => !entry.count)) return;
        const total = entries.reduce((sum, entry) => sum + entry.count, 0);
        if (total > limit) {
          notes.push(`${building.label}: ${total} guests on the night of ${night}, above its recorded capacity of ${building.capacity}.`);
        }
      });
    });

    const status = conflicts.length
      ? "conflict"
      : groupStays.length > 1
        ? "shared"
        : groupStays.length === 1
          ? "in-use"
          : "available";

    return {
      ...group,
      status,
      stays: groupStays,
      conflicts,
      notes: [...new Set(notes)],
    };
  });
}

/*
  Allocation check for one record (a booking or hosting being edited)
  against everything else that holds lodging, hosting included even
  though it is hidden from the guest calendars. Same rules as
  describeLodgingAvailability: the same room on the same night is a clash
  (certain); a shared building without room detail on both sides cannot
  be ruled out (not certain). Shared bunk and camping areas are fine.
*/
export function findLodgingConflicts(record, others = []) {
  const nights = getLodgingNights(record);
  const mine = getBookingLodgingAssignments(record);
  if (!nights.length || !mine.length) return [];

  const results = [];
  others.forEach((other) => {
    if (!other || String(other.id) === String(record?.id) || !countsForLodgingOccupancy(other)) return;
    const shared = sharedNights(nights, getLodgingNights(other));
    if (!shared.length) return;

    getBookingLodgingAssignments(other).forEach((theirs) => {
      const entry = mine.find((assignment) => assignment.buildingId === theirs.buildingId);
      if (!entry) return;
      const theirRooms = new Set(theirs.rooms.map((room) => room.key));
      const rooms = entry.rooms.filter((room) => theirRooms.has(room.key)).map((room) => room.label);
      const building = LODGING_BUILDINGS.find((item) => item.id === entry.buildingId);
      const unsure = getLodgingBuildingRooms(building).length > 0
        ? !entry.hasRoomDetail || !theirs.hasRoomDetail
        : !building?.areas;
      if (rooms.length || unsure) {
        results.push({ record: other, buildingLabel: entry.label, rooms, nights: shared, certain: rooms.length > 0 });
      }
    });
  });
  return results;
}

// One line per clash, e.g. "Unavailable — Hosting: Board retreat (Bethel Upper Floor Room 1, night of 2027-06-01)".
export function describeLodgingConflict({ record, buildingLabel, rooms, nights, certain }) {
  const who = `${isHostRecord(record) ? "Hosting: " : ""}${record?.organizationName || "Unnamed Organization"}`;
  const where = rooms.length ? `${buildingLabel} ${rooms.join(", ")}` : `${buildingLabel}, room detail missing`;
  const when = nights.length === 1 ? `night of ${nights[0]}` : `${nights.length} nights from ${nights[0]}`;
  return `${certain ? "Unavailable" : "Possible clash"} — ${who} (${where}, ${when})`;
}

/*
  Nights where a building this record uses would hold more guests than its
  recorded capacity, counting the record plus every other stay there that
  night (hosting included). Unknown counts add nothing, so each warning is
  certain; buildings with no recorded capacity (Camping) are never flagged.
*/
export function findCapacityOverflows(record, others = []) {
  const nights = getLodgingNights(record);
  const mine = getBookingLodgingAssignments(record).filter((entry) => entry.count);
  if (!nights.length || !mine.length) return [];

  const stays = others
    .filter((other) => other && String(other.id) !== String(record?.id) && countsForLodgingOccupancy(other))
    .map((other) => ({ record: other, nights: new Set(getLodgingNights(other)), assignments: getBookingLodgingAssignments(other) }));

  return mine.flatMap((entry) => {
    const building = LODGING_BUILDINGS.find((item) => item.id === entry.buildingId);
    const limit = getLodgingCapacityLimit(building);
    if (!limit) return [];

    const overNights = [];
    const sharedWith = new Map();
    let peak = 0;
    nights.forEach((night) => {
      const here = stays
        .filter((stay) => stay.nights.has(night))
        .map((stay) => ({ record: stay.record, count: stay.assignments.find((item) => item.buildingId === entry.buildingId)?.count || 0 }))
        .filter((stay) => stay.count);
      const total = here.reduce((sum, stay) => sum + stay.count, entry.count);
      if (total <= limit) return;
      overNights.push(night);
      peak = Math.max(peak, total);
      here.forEach((stay) => sharedWith.set(String(stay.record.id), stay.record));
    });

    return overNights.length
      ? [{ buildingLabel: entry.label, capacity: building.capacity, peak, nights: overNights, records: [...sharedWith.values()] }]
      : [];
  });
}

// e.g. "Over capacity — Bethel: 84 guests, capacity 70 (2 nights from 2026-11-20, shared with Cedar Hill Church)".
export function describeCapacityOverflow({ buildingLabel, capacity, peak, nights, records }) {
  const when = nights.length === 1 ? `night of ${nights[0]}` : `${nights.length} nights from ${nights[0]}`;
  const names = records.map((other) => `${isHostRecord(other) ? "Hosting: " : ""}${other.organizationName || "Unnamed Organization"}`);
  const shared = names.length ? `, shared with ${names.join(", ")}` : "";
  return `Over capacity — ${buildingLabel}: ${peak} guests, capacity ${capacity} (${when}${shared})`;
}

// Lines for the "Save anyway?" prompt: certain room clashes and capacity overflows.
export function getLodgingSaveWarnings(record, others = []) {
  return [
    ...findLodgingConflicts(record, others).filter((conflict) => conflict.certain).map(describeLodgingConflict),
    ...findCapacityOverflows(record, others).map(describeCapacityOverflow),
  ];
}

/*
  Linen text for the linen_sets column, shared by Create Booking and the
  Housing tab. Requests for individual pieces are included (AUDIT-040).
*/
export function buildLinenSummary(linenOption, linenSets, linenPieces) {
  if (linenOption === "No") return "No";
  const parts = [];
  if (String(linenSets || "").trim()) parts.push(`${linenSets} full set(s)`);
  if (String(linenPieces || "").trim()) parts.push(`${linenPieces} piece(s)`);
  return parts.length ? `${linenOption} - ${parts.join(", ")}` : linenOption || "";
}

/*
  Building counts typed on a booking form: the lodging summary, and the
  Housing tab's used/unused marks kept in step when the record has them.
*/
export function getLodgingSaveValues(formData, existingBooking) {
  const existingDetails = existingBooking?.rentalFormDetails || {};
  const existingUsage =
    existingDetails.housingUsage && typeof existingDetails.housingUsage === "object"
      ? existingDetails.housingUsage
      : null;
  const usage = { ...(existingUsage || {}) };
  // Only the booking form sends these marks; other callers keep the old rule.
  const unknownMarks = formData.lodgingCountUnknown && typeof formData.lodgingCountUnknown === "object"
    ? formData.lodgingCountUnknown
    : null;
  const wasUnknown = getUnknownCountMarks(existingDetails);

  LODGING_BUILDINGS.forEach(({ field: name }) => {
    const countChanged = String(formData[name] || "") !== String(existingDetails[name] || "");
    const markChanged = unknownMarks && Boolean(unknownMarks[name]) !== Boolean(wasUnknown[name]);
    if (countChanged || markChanged) {
      usage[name] = Number(formData[name]) > 0 || Boolean(unknownMarks?.[name]);
    }
  });

  const hasUnknownMark = Boolean(unknownMarks && Object.values(unknownMarks).some(Boolean));

  return {
    summary: buildLodgingSummary({ ...existingDetails, ...formData }, usage),
    housingUsage: existingUsage || hasUnknownMark ? usage : null,
  };
}

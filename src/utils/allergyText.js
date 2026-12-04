import { buildAllergiesSummary } from "../constants/bookingFormOptions.js";

export function getSavedAllergies(booking) {
  const allergies = booking.rentalFormDetails?.allergies;
  return Array.isArray(allergies) && allergies.length > 0
    ? allergies
    : [{ name: "", count: "" }];
}

// Filled rows only, so an empty row is not a change.
export function getFilledAllergies(allergies) {
  return allergies
    .map((allergy) => ({
      name: String(allergy.name || "").trim(),
      count: String(allergy.count || "").trim(),
    }))
    .filter((allergy) => allergy.name);
}

/*
  Food Allergies after the allergy list or its notes change: the new list
  summary, then whatever other text the box held (imported sheet text or
  typed by hand), so a list edit never loses it. The other text is the
  box minus the previous list summary at its start.
*/
export function buildFoodAllergiesText(previousData, nextData) {
  const text = String(previousData.foodAllergies || "").trim();
  const previousSummary = buildAllergiesSummary(previousData);
  let otherText = text;
  if (previousSummary && text === previousSummary) otherText = "";
  else if (previousSummary && text.startsWith(`${previousSummary}; `)) {
    otherText = text.slice(previousSummary.length + 2);
  }

  return [buildAllergiesSummary(nextData), otherText].filter(Boolean).join("; ");
}

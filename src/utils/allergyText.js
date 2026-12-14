import { allergyOptionGroups, buildAllergiesSummary } from "../constants/bookingFormOptions.js";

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

const ALLERGY_OPTIONS = allergyOptionGroups.flatMap((group) => group.options);

// Spreadsheet shorthand the option names don't cover.
const ALLERGY_ALIASES = {
  gf: "Gluten free",
  df: "Dairy free",
  veg: "Vegetarian",
  veggie: "Vegetarian",
  celiac: "Celiac / strict gluten free",
  coeliac: "Celiac / strict gluten free",
  lactose: "Lactose intolerant",
  milk: "Milk / dairy allergy",
};

function matchAllergyOption(name) {
  const key = name.toLowerCase().replace(/[.]/g, "").replace(/-/g, " ").replace(/\s+/g, " ").trim();
  if (ALLERGY_ALIASES[key]) return ALLERGY_ALIASES[key];

  const base = key.replace(/ allerg(y|ies)$/, "");
  for (const word of [key, base, base.replace(/s$/, "")]) {
    for (const suffix of ["", " allergy", " free"]) {
      const option = ALLERGY_OPTIONS.find((candidate) => candidate.toLowerCase() === word + suffix);
      if (option) return option;
    }
  }
  return "";
}

/*
  Pasted free text ("2 nut, 1 GF; peanut x3") as allergy rows. Each entry
  is a name with an optional count before or after it. A name that matches
  no option keeps its own text, so the form shows it as an existing value.
*/
export function parseAllergyText(text) {
  return String(text || "")
    .split(/[,;\n&]|\band\b/i)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const leading = part.match(/^(\d+)\s*(?:[x×:-]\s*)?(.+)$/i);
      const trailing = part.match(/^(.+?)(?:\s*[x×:-]\s*|\s*\(|\s+)(\d+)\)?$/i);
      const [name, count] = leading
        ? [leading[2], leading[1]]
        : trailing
          ? [trailing[1], trailing[2]]
          : [part, ""];
      const option = matchAllergyOption(name);
      return { name: option || name.trim(), count, matched: Boolean(option) };
    });
}

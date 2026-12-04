/*
  Option lists shared by the Create Booking form and the imported-booking
  Edit form, so both offer the same choices.
*/

import { LODGING_BUILDINGS } from "./lodgingConstants.js";

export const retreatTypes = [
  "Church",
  "Church - Men",
  "Church - Women",
  "Church - Youth",
  "Church - Children",
  "Christian Organization",
  "Ministry",
  "Personal Retreat",
  "Personal Retreat - Family",
  "Personal Retreat - Women",
  "Personal Retreat - Men",
  "High School Students",
  "College Students",
  "Elementary Students",
  "InterVarsity Staff",
  "InterVarsity College Students",
  "InterVarsity Graduate Students",
  "InterVarsity Alumni",
  "Family Reunion",
  "Local Organization",
  "Family Camp",
  "Other",
];

export const activityOptions = [
  "Hebron: Dining Hall",
  "Hebron: Climbing Wall",
  "Hebron: OverFlow",
  "Hebron: Meeting Space",

  "Bethel: Meeting Space",

  "Field: Front of Hebron",
  "Field: Back of Hebron",

  "Fire pit",
  "Swimming",
  "Boating",
  "Volleyball Court",
  "Basketball Court",

  "Other",
];

// Building count fields, in Create Booking form names.
export const LODGING_FORM_FIELDS = LODGING_BUILDINGS.map((building) => ({
  name: building.field,
  label: building.label,
  capacity: building.capacity,
  image: building.image,
}));

export const ethnicBreakdownOptions = [
  {
    value: "",
    label: "Select an option",
    description: "",
  },
  {
    value: "White",
    label: "White",
    description:
      "Including European, North African, and Middle Eastern origins",
  },
  {
    value: "Black or African American",
    label: "Black or African American",
    description:
      "Origins in Black racial groups of Africa",
  },
  {
    value: "American Indian or Alaska Native",
    label: "American Indian or Alaska Native",
    description:
      "Origins in Indigenous peoples of the Americas",
  },
  {
    value: "Asian",
    label: "Asian",
    description:
      "Origins in East, Southeast Asia, or the Indian subcontinent",
  },
  {
    value: "Native Hawaiian or Other Pacific Islander",
    label: "Native Hawaiian or Other Pacific Islander",
    description:
      "Origins in the original peoples of Hawaii, Guam, Samoa, or other Pacific Islands",
  },
];

export function formatTimeOptionLabel(value) {
  const match =
    String(value || "").match(
      /^(\d{1,2}):(\d{2})$/
    );

  if (!match) {
    return String(value || "");
  }

  const hour24 =
    Number(match[1]);

  const minute =
    match[2];

  const period =
    hour24 >= 12 ? "PM" : "AM";

  const hour12 =
    hour24 % 12 || 12;

  return `${hour12}:${minute} ${period}`;
}


function buildTimeOptions(
  startHour,
  startMinute,
  endHour,
  endMinute
) {
  const options = [];

  let currentMinutes =
    startHour * 60 + startMinute;

  const endMinutes =
    endHour * 60 + endMinute;

  while (currentMinutes <= endMinutes) {
    const hour24 =
      Math.floor(currentMinutes / 60);

    const minute =
      currentMinutes % 60;

    const value =
      `${String(hour24).padStart(2, "0")}:${String(
        minute
      ).padStart(2, "0")}`;

    options.push({
      value,
      label: formatTimeOptionLabel(value),
    });

    currentMinutes += 15;
  }

  return options;
}


export const breakfastTimeOptions =
  buildTimeOptions(
    6,
    0,
    9,
    30
  );

export const lunchTimeOptions =
  buildTimeOptions(
    11,
    30,
    13,
    30
  );

export const dinnerTimeOptions =
  buildTimeOptions(
    17,
    0,
    19,
    0
  );


export const paymentMethods = [
  "",
  "Check",
  "Credit Card",
  "Debit Card",
  "ACH",
  "Ramp",
  "Cash",
  "Stripe",
  "Other",
];

export const allergyOptionGroups = [
  {
    label: "Common Food Allergies",
    options: [
      "Peanut allergy",
      "Tree nut allergy",
      "Milk / dairy allergy",
      "Egg allergy",
      "Wheat allergy",
      "Soy allergy",
      "Fish allergy",
      "Shellfish allergy",
      "Sesame allergy",
      "Corn allergy",
      "Coconut allergy",
      "Strawberry allergy",
    ],
  },
  {
    label: "Nut Allergies",
    options: [
      "Almond allergy",
      "Cashew allergy",
      "Walnut allergy",
      "Pecan allergy",
      "Pistachio allergy",
      "Hazelnut allergy",
    ],
  },
  {
    label: "Seafood Allergies",
    options: [
      "Shrimp allergy",
      "Crab allergy",
      "Lobster allergy",
      "Clam allergy",
      "Oyster allergy",
      "Scallop allergy",
    ],
  },
  {
    label: "Dietary Restrictions / Intolerances",
    options: [
      "Gluten free",
      "Celiac / strict gluten free",
      "Dairy free",
      "Lactose intolerant",
      "Egg free",
      "Soy free",
      "Nut free",
      "Low sodium",
    ],
  },
  {
    label: "Diet Preferences / Religious Restrictions",
    options: [
      "Vegetarian",
      "Vegan",
      "Pescatarian",
      "No pork",
      "Halal",
      "Kosher",
    ],
  },
  {
    label: "Other",
    options: [
      "Other food allergy",
      "Other dietary restriction",
    ],
  },
];

// Allergy list (and its notes) as one line, as saved in Food Allergies.
export function buildAllergiesSummary(formData) {
  const allergyEntries = (
    formData.allergies || []
  )
    .map((allergy) => {
      const name = String(
        allergy.name || ""
      ).trim();

      const count = String(
        allergy.count || ""
      ).trim();

      if (!name) {
        return "";
      }

      if (count) {
        return `${count} - ${name}`;
      }

      return name;
    })
    .filter(Boolean);


  const additionalNotes = String(
    formData.allergyNotes || ""
  ).trim();


  if (additionalNotes) {
    allergyEntries.push(
      `Additional notes: ${additionalNotes}`
    );
  }


  return allergyEntries.join("; ");
}

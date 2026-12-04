import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

import {
  FaUsers,
  FaCalendarAlt,
  FaDollarSign,
  FaUtensils,
  FaBed,
  FaFileContract,
  FaCheckCircle,
  FaExclamationTriangle,
  FaInfoCircle,
} from "react-icons/fa";

import {
  saveBooking,
  getBookingSaveErrorMessage,
} from "../services/bookingService";
import {
  applyBookingClassification,
  BOOKING_CLASSIFICATION_OPTIONS,
  getBookingClassificationValue,
} from "../utils/bookingClassification";
import {
  getLodgingSaveWarnings,
  buildLinenSummary,
  getLodgingSaveValues,
  getUnknownCountMarks,
  hasLodgingRoomDetail,
} from "../utils/lodgingUtils";
import { isHousingAuthoritative } from "../utils/masterImportMerge";
import { getMissingBookingFields } from "../utils/bookingDraft";
import { completeDraftWithClient, saveDraftWithClient } from "../services/bookingDrafts";
import { supabase } from "../lib/supabaseClient";
import { normalizeServiceTime } from "../utils/mealPlan";

import {
  parseDesiredDateRange,
  getBookingInquiryDateValue,
  getTodayInputValue,
} from "../utils/dateUtils";
import {
 getStayDates,
 formatMealScheduleDate,
 getMealTotals,
 getMealScheduleBounds,
} from "../utils/dateUtils";

import {
  FaUser,
  FaChild,
  FaUserMinus,
  FaUserPlus,
  FaGlobeAmericas,
  FaMoon,
} from "react-icons/fa";




/* =========================================================
   OPTIONS
========================================================= */



import { MEAL_TYPES } from "../constants/mealConstants";
import {
  breakfastTimeOptions,
  dinnerTimeOptions,
  buildAllergiesSummary,
  retreatTypes,
  ethnicBreakdownOptions,
  formatTimeOptionLabel,
  lunchTimeOptions,
  paymentMethods,
  LODGING_FORM_FIELDS,
} from "../constants/bookingFormOptions";
import TimeField from "../components/TimeField";
import MealScheduleGrid from "../components/MealScheduleGrid";
import AllergyListField from "../components/AllergyListField";
import ActivityListField from "../components/ActivityListField";
import FacilityListField from "../components/FacilityListField";
import LodgingLinensFields from "../components/LodgingLinensFields";
import HostSelect from "../components/HostSelect";
import { getBookingHost, withBookingHost } from "../utils/bookingHost";
import { getSecondaryContactLabel, isPersonalRetreatType } from "../utils/secondaryContact";






// One building list for every screen (src/constants/lodgingConstants.js).



/* =========================================================
   TEST DATA
   Used by the Fill Test Data button.
========================================================= */

const TEST_BOOKING_DATA = {
  /* Group */
  organizationName: "Test Community Church",
  retreatType: "Church - Youth",
  startDate: "2027-06-18",
  endDate: "2027-06-20",
  mailingAddress: "123 Test Street, Nashua, NH 03060",

  /* Contact */
  contactName: "Jordan Test",
  phone: "603-555-0142",
  email: "jordan.test@example.com",

  /* Optional Secondary Contact */
  secondaryContactName: "Taylor Test",
  secondaryContactPhone: "603-555-0187",
  secondaryContactEmail: "taylor.test@example.com",

  /* Guest Information */
  approxTotalGuests: "50",
  approxAdultGuests: "12",
  approxChildrenUnder3: "3",
  approxChildren3to17: "35",
  minimumGuarantee: "45",
  maximumGuarantee: "55",

  actualAdultGuests: "10",
  actualChildrenUnder3: "2",
  actualChildren3to17: "35",

  ethnicBreakdown: "White",

  adultRateQuoted: "115",
  childRateQuoted: "85",

  numberOfNights: "2",
  numberOfMeals: "6",

  /* Inquiry & Payment (progress is tracked in the guest portal) */
  inquiryDate: "2026-09-03",
  depositAmount: "250",
  paymentMethod: "Check",

  /* Arrival / Departure */
  arrivalTime: "16:00",
  departureTime: "13:00",

  /* Meals */
  mealSchedule: {
    "2027-06-18": {
      breakfast: false,
      lunch: false,
      dinner: true,
    },

    "2027-06-19": {
      breakfast: true,
      lunch: true,
      dinner: true,
    },

    "2027-06-20": {
      breakfast: true,
      lunch: true,
      dinner: false,
    },
  },

  /* Day Campers */
  dayCamperCount: "6",
  dayCamperMeals: "2",

  breakfastTime: "08:00",
  lunchTime: "12:00",
  dinnerTime: "18:00",

  allergies: [
    {
      name: "Gluten free",
      count: "2",
    },
    {
      name: "Peanut allergy",
      count: "1",
    },
    {
      name: "Dairy free",
      count: "1",
    },
  ],

  allergyNotes:
    "Peanut allergy is severe. Please avoid cross-contamination.",

  mealNotes:
    "Saturday dinner should be served at 5:30 PM instead of 6:00 PM.",

  /* Activities */
  activities: [
    {
      date: "2027-06-18",
      time: "19:30",
      activity: "Fire pit",
    },
    {
      date: "2027-06-19",
      time: "10:00",
      activity: "Hebron: Climbing Wall",
    },
    {
      date: "2027-06-19",
      time: "14:00",
      activity: "Boating",
    },
  ],

  activityNotes:
    "Climbing wall group should arrive 15 minutes early. Boating is weather dependent.",

  /* Facilities */
  facilities: [
    {
      date: "2027-06-18",
      time: "14:30",
      task: "Set up chairs and keyboard in Bethel meeting space",
      assignedTo: "Program Staff",
      notes: "Arrange 50 chairs in rows and confirm extension cords are available.",
    },
    {
      date: "2027-06-19",
      time: "17:00",
      task: "Prepare fire pit area",
      assignedTo: "Facilities Staff",
      notes: "Set out firewood, benches, and water bucket before the evening program.",
    },
  ],

  facilityNotes:
    "Please complete Friday setup before the group arrives at 4:00 PM.",

  /* Lodging */
  lodgingBethel: "10",
  lodgingHebronThird: "8",
  lodgingHebronBunks: "8",
  lodgingDothan: "6",
  lodgingAjalon: "5",
  lodgingCapernaum: "4",
  lodgingGuestHouse: "6",

  /* Linens */
  linenOption: "Some",
  linenSets: "12",
  linenPieces: "18",

  /* Notes */
  notes:
    "TEST BOOKING: youth retreat. Group would like an early check-in if possible. This record is only for software testing.",
};

function cleanInquiryPrefillValue(value) {
  const text = String(value ?? "").trim();

  if (
    !text ||
    text === "No contact name" ||
    text === "No email provided" ||
    text === "No phone provided"
  ) {
    return "";
  }

  return text;
}


function getPhoneDigits(value) {
  let digits = String(value ?? "")
    .replace(/\D/g, "");

  /*
    Accept pasted U.S. numbers that include
    the leading country code, such as:
      +1 (603) 555-0142

    The form itself stores/displays the
    standard 10-digit U.S. number.
  */
  if (
    digits.length === 11 &&
    digits.startsWith("1")
  ) {
    digits = digits.slice(1);
  }

  return digits.slice(0, 10);
}


function formatPhoneNumberInput(value) {
  const digits = getPhoneDigits(value);

  if (digits.length <= 3) {
    return digits;
  }

  if (digits.length <= 6) {
    return `${digits.slice(0, 3)}-${digits.slice(3)}`;
  }

  return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6, 10)}`;
}

function getInquiryPrefillAddress(inquiry) {
  if (!inquiry) {
    return "";
  }

  /*
    First use the normalized inquiry field.
  */
  const normalizedAddress =
    cleanInquiryPrefillValue(
      inquiry.inquiryAddress
    );

  if (normalizedAddress) {
    return normalizedAddress;
  }

  /*
    Fall back to the original spreadsheet row.

    This matches the same fallback behavior used
    by InquirySpreadsheetView.
  */
  const rawData =
    inquiry.rawSpreadsheetData;

  if (
    !rawData ||
    typeof rawData !== "object"
  ) {
    return "";
  }

  return cleanInquiryPrefillValue(
    rawData["Mailing address"] ||
    rawData["Mailing Address"] ||
    rawData["Address"] ||
    ""
  );
}

function getNumberOfNightsBetweenDates(
  startDate,
  endDate
) {
  if (!startDate || !endDate) {
    return "";
  }

  const start =
    new Date(`${startDate}T00:00:00Z`);

  const end =
    new Date(`${endDate}T00:00:00Z`);

  if (
    Number.isNaN(start.getTime()) ||
    Number.isNaN(end.getTime()) ||
    end < start
  ) {
    return "";
  }

  const millisecondsPerDay =
    1000 * 60 * 60 * 24;

  return String(
    Math.round(
      (end - start) /
      millisecondsPerDay
    )
  );
}

/*
  Typed time box. The native time input rejected "3pm" (it left the
  minutes blank and the browser blocked saving), so this accepts 3pm,
  3:30 pm or 15:00, stores HH:MM, and shows 3:00 PM.
*/

function validateRequiredBookingFields(formData) {
  const errors = [];

  for (const [field, label] of [["arrivalTime", "Arrival"], ["departureTime", "Departure"]]) {
    if (formData[field] && !normalizeServiceTime(formData[field])) {
      errors.push(`${label} time "${formData[field]}" isn't a time we recognise. Try 3pm, 3:30 pm or 15:00.`);
    }
  }

  // Required fields: one shared list (utils/bookingDraft.js), also used by drafts.
  getMissingBookingFields(formData).forEach((field) => {
    errors.push(`${field.label} is required.`);
  });


  const phoneDigits =
    getPhoneDigits(formData.phone);

  if (
    formData.phone &&
    phoneDigits.length !== 10
  ) {
    errors.push(
      "Phone number must contain exactly 10 digits."
    );
  }

  const secondaryContactPhone = String(
    formData.secondaryContactPhone ?? ""
  ).trim();

  if (
    secondaryContactPhone &&
    getPhoneDigits(secondaryContactPhone).length !== 10
  ) {
    errors.push(
      "Secondary contact phone number must contain exactly 10 digits."
    );
  }

  if (
    formData.startDate &&
    formData.endDate &&
    formData.endDate < formData.startDate
  ) {
    errors.push(
      "Departure date cannot be before arrival date."
    );
  }

  const dayCamperCountText = String(
    formData.dayCamperCount ?? ""
  ).trim();

  const dayCamperMealsText = String(
    formData.dayCamperMeals ?? ""
  ).trim();

  if (dayCamperCountText) {
    const dayCamperCount = Number(dayCamperCountText);

    if (
      !Number.isFinite(dayCamperCount) ||
      dayCamperCount < 0 ||
      !Number.isInteger(dayCamperCount)
    ) {
      errors.push("# of Day Campers must be a whole number of 0 or greater.");
    }
  }

  if (dayCamperMealsText) {
    const dayCamperMeals = Number(dayCamperMealsText);

    if (
      !Number.isFinite(dayCamperMeals) ||
      dayCamperMeals < 0 ||
      !Number.isInteger(dayCamperMeals)
    ) {
      errors.push("# of Day Camper Meals must be a whole number of 0 or greater.");
    }
  }

  return errors;
}

function createInitialFormState(
  initialInquiry = null
) {
  const baseState = {
    /* Group */
    organizationName: "",
    retreatType: "",
    startDate: "",
    endDate: "",
    mailingAddress: "",

    /* Contact */
    contactName: "",
    phone: "",
    email: "",

    /* Optional Secondary Contact */
    secondaryContactName: "",
    secondaryContactPhone: "",
    secondaryContactEmail: "",

    /* Guest Information */
    approxTotalGuests: "",

    approxAdultGuests: "",
    approxChildrenUnder3: "",
    approxChildren3to17: "",

    minimumGuarantee: "",
    maximumGuarantee: "",

    actualAdultGuests: "",
    actualChildrenUnder3: "",
    actualChildren3to17: "",

    ethnicBreakdown: "",

    adultRateQuoted: "",
    childRateQuoted: "",

    numberOfNights: "",
    numberOfMeals: "",

    /* Booking Timeline */
    inquiryDate: getTodayInputValue(),
    contractSentDate: "",
    returnContractByDate: "",
    contractReturnedDate: "",

    /* Payments / Documents */
    depositReceivedDate: "",
    depositAmount: "",
    insuranceCertificateDate: "",
    notificationDate: "",
    paymentMethod: "",

    /* Arrival / Departure */
    arrivalTime: "",
    departureTime: "",

    /* Meals */
    mealSchedule: {},
    /* Day Campers */
    dayCamperCount: "",
    dayCamperMeals: "",

    firstMeal: "",
    lastMeal: "",
    breakfastTime: "",
    lunchTime: "",
    dinnerTime: "",

    allergies: [
      {
        name: "",
        count: "",
      },
    ],

    allergyNotes: "",

    /* Activities */
    activities: [
      {
        date: "",
        time: "",
        activity: "",
      },
    ],

    activityNotes: "",

    /* Facilities */
    facilities: [
      {
        date: "",
        time: "",
        task: "",
        assignedTo: "",
        notes: "",
      },
    ],

    facilityNotes: "",

    mealNotes: "",

    /* Lodging */
    lodgingBethel: "",
    lodgingHebronThird: "",
    lodgingHebronBunks: "",
    lodgingDothan: "",
    lodgingAjalon: "",
    lodgingCapernaum: "",
    lodgingGuestHouse: "",
    lodgingCamping: "",
    // "Don't know yet" choices: nothing about lodging, or a building's number.
    lodgingUnknown: false,
    lodgingCountUnknown: {},

    /* Linens */
    linenOption: "No",
    linenSets: "",
    linenPieces: "",

    /* Notes */
    notes: "",


    /*
      Inquiry conversion metadata.

      These are preserved inside
      rentalFormDetails when the booking
      is eventually saved.
    */
    sourceInquiryId: "",
    sourceInquirySheet: "",
    sourceInquiryRowNumber: "",
    sourceInquiryDesiredDatesText: "",
    sourceInquiryEstimatedSize: "",
    sourceInquiryDisposition: "",
  };


  if (!initialInquiry) {
    return baseState;
  }


  /*
    Guest web-form submissions carry their extra
    structured fields inside guestFormDetails.
  */
  const guestDetails =
    initialInquiry?.guestFormDetails &&
    typeof initialInquiry.guestFormDetails === "object" &&
    !Array.isArray(initialInquiry.guestFormDetails)
      ? initialInquiry.guestFormDetails
      : {};


  const desiredDatesText =
    cleanInquiryPrefillValue(
      initialInquiry.desiredDatesText
    );

  const estimatedSize =
    cleanInquiryPrefillValue(
      initialInquiry.attendeeCount
    );

  const disposition =
    cleanInquiryPrefillValue(
      initialInquiry.inquiryDisposition
    );

  /*
    Try to turn the original Desired Dates text
    into actual form dates.

    If the parser cannot understand the text,
    these simply remain blank.
  */
  const parsedDesiredDates =
    parseDesiredDateRange(
      desiredDatesText
    );


  const prefillStartDate =
    cleanInquiryPrefillValue(
      initialInquiry.startDate
    ) ||
    parsedDesiredDates.startDate ||
    "";


  const prefillEndDate =
    cleanInquiryPrefillValue(
      initialInquiry.endDate
    ) ||
    parsedDesiredDates.endDate ||
    "";


  const prefillNumberOfNights =
    getNumberOfNightsBetweenDates(
      prefillStartDate,
      prefillEndDate
    );

  const originalNotes =
    cleanInquiryPrefillValue(
      initialInquiry.notes
    );


  const inquiryContext = [
    disposition
      ? `Original inquiry disposition: ${disposition}`
      : "",
  ]
    .filter(Boolean)
    .join("\n");


  return {
    ...baseState,

    organizationName:
      cleanInquiryPrefillValue(
        initialInquiry.organizationName
      ),

    retreatType:
      cleanInquiryPrefillValue(
        initialInquiry.retreatType
      ),

    contactName:
      cleanInquiryPrefillValue(
        initialInquiry.contactName
      ),

    phone:
      formatPhoneNumberInput(
        cleanInquiryPrefillValue(
          initialInquiry.phone
        )
      ),

    email:
      cleanInquiryPrefillValue(
        initialInquiry.email
      ),

    secondaryContactName:
      cleanInquiryPrefillValue(
        initialInquiry.rentalFormDetails?.secondaryContactName ??
        initialInquiry.secondaryContactName ??
        guestDetails.secondaryContactName
      ),

    secondaryContactPhone:
      formatPhoneNumberInput(
        cleanInquiryPrefillValue(
          initialInquiry.rentalFormDetails?.secondaryContactPhone ??
          initialInquiry.secondaryContactPhone ??
          guestDetails.secondaryContactPhone
        )
      ),

    secondaryContactEmail:
      cleanInquiryPrefillValue(
        initialInquiry.rentalFormDetails?.secondaryContactEmail ??
        initialInquiry.secondaryContactEmail ??
        guestDetails.secondaryContactEmail
      ),

    mailingAddress:
      getInquiryPrefillAddress(
        initialInquiry
      ),


    /*
      Use actual booking dates if they already exist.

      Otherwise try to parse the inquiry's
      Desired Dates column.
    */
    startDate:
      prefillStartDate,

    endDate:
      prefillEndDate,


    /*
      Preserve the inquiry's total estimated size.

      Do NOT pretend that the entire number
      represents adults or children.
    */
    approxTotalGuests:
      estimatedSize,

    /* Extra guest-web-form attendance fields. */
    approxAdultGuests:
      String(guestDetails.approxAdultGuests ?? ""),

    approxChildrenUnder3:
      String(guestDetails.approxChildrenUnder3 ?? ""),

    approxChildren3to17:
      String(guestDetails.approxChildren3to17 ?? ""),


    numberOfNights:
      String(
        guestDetails.numberOfNights ??
        prefillNumberOfNights ??
        ""
      ),

    numberOfMeals:
      String(guestDetails.numberOfMeals ?? ""),


    /*
      Guest-submitted document dates stay guest-reported
      source facts. They do not automatically become the
      staff's official received dates or drive status.
    */
    depositAmount:
      String(guestDetails.depositAmount ?? ""),

    paymentMethod:
      guestDetails.paymentMethod || "",

    arrivalTime:
      guestDetails.arrivalTime || "",

    departureTime:
      guestDetails.departureTime || "",

    mealSchedule:
      guestDetails.mealSchedule &&
      typeof guestDetails.mealSchedule === "object" &&
      !Array.isArray(guestDetails.mealSchedule)
        ? guestDetails.mealSchedule
        : {},

    breakfastTime:
      guestDetails.breakfastTime || "",

    lunchTime:
      guestDetails.lunchTime || "",

    dinnerTime:
      guestDetails.dinnerTime || "",

    allergies:
      Array.isArray(guestDetails.allergies) &&
      guestDetails.allergies.length > 0
        ? guestDetails.allergies
        : baseState.allergies,

    allergyNotes:
      guestDetails.allergyNotes || "",

    mealNotes:
      guestDetails.mealNotes || "",

    activities:
      Array.isArray(guestDetails.activities) &&
      guestDetails.activities.length > 0
        ? guestDetails.activities
        : baseState.activities,

    linenOption:
      guestDetails.linenOption || "No",

    linenSets:
      String(guestDetails.linenSets ?? ""),

    linenPieces:
      String(guestDetails.linenPieces ?? ""),

    guestReportedContractReturnedDate:
      guestDetails.guestReportedContractReturnedDate || "",

    guestReportedDepositSentDate:
      guestDetails.guestReportedDepositSentDate || "",

    guestReportedInsuranceCertificateSentDate:
      guestDetails.guestReportedInsuranceCertificateSentDate || "",


    inquiryDate:
      getBookingInquiryDateValue(
        initialInquiry
      ) ||
      baseState.inquiryDate,


    notes: [
      originalNotes,
      inquiryContext,
    ]
      .filter(Boolean)
      .join("\n\n"),


    /*
      Preserve where this booking came from.
    */
    sourceInquiryId:
      initialInquiry.id || "",

    sourceInquirySheet:
      initialInquiry.sourceSheet || "",

    sourceInquiryRowNumber:
      initialInquiry.sourceRowNumber || "",

    sourceInquiryDesiredDatesText:
      desiredDatesText,

    sourceInquiryEstimatedSize:
      estimatedSize,

    sourceInquiryDisposition:
      disposition,
  };
}

function createExistingBookingFormState(booking) {
  const baseState =
    createInitialFormState();

  if (!booking) {
    return baseState;
  }

  const details =
    booking.rentalFormDetails &&
    typeof booking.rentalFormDetails === "object"
      ? booking.rentalFormDetails
      : {};

  const savedAllergies =
    Array.isArray(details.allergies) &&
    details.allergies.length > 0
      ? details.allergies
      : [
          {
            name: "",
            count: "",
          },
        ];

  const savedMealSchedule =
    details.mealSchedule &&
    typeof details.mealSchedule === "object" &&
    !Array.isArray(details.mealSchedule)
      ? details.mealSchedule
      : {};

  const savedActivities =
    Array.isArray(details.activities) &&
    details.activities.length > 0
      ? details.activities
      : [
          {
            date: "",
            time: "",
            activity: "",
          },
        ];

  const savedFacilities =
    Array.isArray(details.facilities) &&
    details.facilities.length > 0
      ? details.facilities
      : [
          {
            date: "",
            time: "",
            task: "",
            assignedTo: "",
            notes: "",
          },
        ];

  /*
    Day camper fields are intentionally simple:
      - one total day-camper count
      - one meals-per-camper count

    The fallbacks below also understand the earlier temporary
    dayCampers array so an already-tested booking can still load.
  */
  const legacyDayCampers =
    Array.isArray(details.dayCampers)
      ? details.dayCampers
      : [];

  const legacyDayCamperCount =
    legacyDayCampers.reduce(
      (total, entry) =>
        total + Number(entry?.count || 0),
      0
    );

  const legacyDayCamperMealServings =
    legacyDayCampers.reduce(
      (total, entry) =>
        total +
        Number(entry?.count || 0) *
          Number(entry?.mealsPerCamper || 0),
      0
    );

  const savedDayCamperCount =
    details.dayCamperCount !== undefined &&
    details.dayCamperCount !== null &&
    String(details.dayCamperCount).trim() !== ""
      ? String(details.dayCamperCount)
      : legacyDayCamperCount > 0
        ? String(legacyDayCamperCount)
        : "";

  const savedDayCamperMeals =
    details.dayCamperMeals !== undefined &&
    details.dayCamperMeals !== null &&
    String(details.dayCamperMeals).trim() !== ""
      ? String(details.dayCamperMeals)
      : legacyDayCamperCount > 0 &&
          legacyDayCamperMealServings > 0
        ? String(
            Math.round(
              legacyDayCamperMealServings /
                legacyDayCamperCount
            )
          )
        : "";

  return {
    ...baseState,
    ...details,

    /* =====================================================
       GROUP
    ===================================================== */

    organizationName:
      details.organizationName ||
      booking.organizationName ||
      "",

    retreatType:
      details.retreatType ||
      booking.retreatType ||
      "",

    startDate:
      details.startDate ||
      booking.startDate ||
      "",

    endDate:
      details.endDate ||
      booking.endDate ||
      "",

    mailingAddress:
      details.mailingAddress ||
      booking.inquiryAddress ||
      "",


    /* =====================================================
       CONTACT
    ===================================================== */

    contactName:
      details.contactName ||
      (
        booking.contactName === "No contact name"
          ? ""
          : booking.contactName
      ) ||
      "",

    phone:
      formatPhoneNumberInput(
        details.phone ||
        (
          booking.phone === "No phone provided"
            ? ""
            : booking.phone
        ) ||
        ""
      ),

    email:
      details.email ||
      (
        booking.email === "No email provided"
          ? ""
          : booking.email
      ) ||
      "",


    /*
      Saved detail fields take precedence, including empty strings,
      so removing a secondary contact does not restore older values.
    */
    secondaryContactName:
      cleanInquiryPrefillValue(
        details.secondaryContactName ??
        booking.secondaryContactName
      ),

    secondaryContactPhone:
      formatPhoneNumberInput(
        details.secondaryContactPhone ??
        booking.secondaryContactPhone
      ),

    secondaryContactEmail:
      cleanInquiryPrefillValue(
        details.secondaryContactEmail ??
        booking.secondaryContactEmail
      ),


    /* =====================================================
       GUEST INFORMATION
    ===================================================== */

    approxTotalGuests:
      details.approxTotalGuests ||
      booking.attendeeCount ||
      "",

    approxAdultGuests:
      details.approxAdultGuests ||
      "",

   approxChildrenUnder3:
    details.approxChildrenUnder3 ||
    "",

  approxChildren3to17:
    details.approxChildren3to17 ||
    details.approxChildrenGuests ||
    "",

    minimumGuarantee:
      details.minimumGuarantee ||
      booking.minPayingGuests ||
      "",

    maximumGuarantee:
      details.maximumGuarantee ||
      booking.maxPayingGuests ||
      "",

    actualAdultGuests:
      details.actualAdultGuests ||
      "",

    actualChildrenUnder3:
      details.actualChildrenUnder3 ||
      "",

    actualChildren3to17:
      details.actualChildren3to17 ||
      details.actualChildrenGuests ||
      "",

    ethnicBreakdown:
      details.ethnicBreakdown ||
      "",

    adultRateQuoted:
      details.adultRateQuoted ||
      booking.guestRate ||
      "",

    childRateQuoted:
      details.childRateQuoted ||
      "",

    numberOfNights:
      details.numberOfNights ||
      booking.nights ||
      "",

    numberOfMeals:
      details.numberOfMeals ||
      booking.mealCount ||
      "",


    /* =====================================================
       BOOKING TIMELINE
    ===================================================== */

    /*
      Left blank when unknown: an import timestamp or today's date
      would otherwise be saved as the real inquiry date.
    */
    inquiryDate:
      getBookingInquiryDateValue(booking),

    contractSentDate:
      details.contractSentDate ||
      "",

    returnContractByDate:
      details.returnContractByDate ||
      "",

    contractReturnedDate:
      details.contractReturnedDate ||
      "",


    /* =====================================================
       PAYMENTS / DOCUMENTS
    ===================================================== */

    depositReceivedDate:
      details.depositReceivedDate ||
      booking.depositReceived ||
      "",

    depositAmount:
      details.depositAmount ||
      booking.deposit ||
      "",

    insuranceCertificateDate:
      details.insuranceCertificateDate ||
      "",

    notificationDate:
      details.notificationDate ||
      "",

    paymentMethod:
      details.paymentMethod ||
      "",


    /* =====================================================
       ARRIVAL / DEPARTURE
    ===================================================== */

    arrivalTime:
      details.arrivalTime ||
      "",

    departureTime:
      details.departureTime ||
      "",


    /* =====================================================
       MEALS
    ===================================================== */

    mealSchedule:
      savedMealSchedule,

    dayCamperCount:
      savedDayCamperCount,

    dayCamperMeals:
      savedDayCamperMeals,

    firstMeal:
      details.firstMeal ||
      "",

    lastMeal:
      details.lastMeal ||
      "",

    breakfastTime:
      details.breakfastTime ||
      "",

    lunchTime:
      details.lunchTime ||
      "",

    dinnerTime:
      details.dinnerTime ||
      "",

    allergies:
      savedAllergies,

    activities:
      savedActivities,

    activityNotes:
      details.activityNotes ||
      "",

    facilities:
      savedFacilities,

    facilityNotes:
      details.facilityNotes ||
      "",

    allergyNotes:
      details.allergyNotes ||
      "",

    mealNotes:
      details.mealNotes ||
      booking.needToKnow ||
      "",


    /* =====================================================
       LODGING
    ===================================================== */

    lodgingBethel:
      details.lodgingBethel ||
      "",

    lodgingHebronThird:
      details.lodgingHebronThird ||
      "",

    lodgingHebronBunks:
      details.lodgingHebronBunks ||
      "",

    lodgingDothan:
      details.lodgingDothan ||
      "",

    lodgingAjalon:
      details.lodgingAjalon ||
      "",

    lodgingCapernaum:
      details.lodgingCapernaum ||
      "",

    lodgingGuestHouse:
      details.lodgingGuestHouse ||
      "",

    lodgingCamping:
      details.lodgingCamping ||
      "",

    // Read from the Housing tab's marks, so the two screens always agree.
    lodgingUnknown: details.lodgingUnknown === true,
    lodgingCountUnknown: getUnknownCountMarks(details),


    /* =====================================================
       LINENS
    ===================================================== */

    linenOption:
      details.linenOption ||
      "No",

    linenSets:
      details.linenSets ||
      "",

    linenPieces:
      details.linenPieces ||
      "",


    /* =====================================================
       NOTES
    ===================================================== */

    notes:
      details.notes ||
      booking.notes ||
      "",


    /* =====================================================
       EXISTING RECORD WORKFLOW
    ===================================================== */

    status:
      booking.status ||
      "Inquiry",

    waitlist:
      booking.waitlist ||
      "No",

    // Booked / Waitlist / Cancelled. Progress lives in the portal.
    classification:
      getBookingClassificationValue(booking),


    /* =====================================================
       INQUIRY-CONVERSION METADATA
       Do not lose these when editing.
    ===================================================== */

    sourceInquiryId:
      details.sourceInquiryId ||
      "",

    sourceInquirySheet:
      details.sourceInquirySheet ||
      "",

    sourceInquiryRowNumber:
      details.sourceInquiryRowNumber ||
      "",

    sourceInquiryDesiredDatesText:
      details.sourceInquiryDesiredDatesText ||
      "",

    sourceInquiryEstimatedSize:
      details.sourceInquiryEstimatedSize ||
      "",

    sourceInquiryDisposition:
      details.sourceInquiryDisposition ||
      "",
  };
}


/* =========================================================
   HELPERS
========================================================= */

function getGuestTotal(
  adults,
  childrenUnder3,
  children3to17
) {
  const values = [
    adults,
    childrenUnder3,
    children3to17,
  ];

  const hasAny =
    values.some(
      (value) =>
        String(value || "").trim() !== ""
    );

  if (!hasAny) {
    return "";
  }

  const total =
    Number(adults || 0) +
    Number(childrenUnder3 || 0) +
    Number(children3to17 || 0);

  // A breakdown adding up to 0 is "not given", so the estimated total is kept (INT-06).
  return total > 0 ? String(total) : "";
}


/*
  Builds the lodging text with the shared builder over the saved Housing
  values plus this form's totals, so editing here keeps room and camping
  detail the Housing tab recorded (AUDIT-005). A building whose total was
  changed here stops claiming "used" from an earlier Housing save.
*/



function buildMealsSummary(formData) {
  const stayDates =
    getStayDates(
      formData.startDate,
      formData.endDate
    );

  const totals =
    getMealTotals(formData);

  const scheduleLines =
    stayDates
      .map((date) => {
        const selectedMeals =
          MEAL_TYPES
            .filter(
              (meal) =>
                formData.mealSchedule?.[
                  date
                ]?.[meal.key]
            )
            .map(
              (meal) =>
                meal.label
            );

        if (
          selectedMeals.length === 0
        ) {
          return "";
        }

        return `${formatMealScheduleDate(
          date
        )}: ${selectedMeals.join(", ")}`;
      })
      .filter(Boolean);

  return [
    totals.total > 0
      ? `Total meals: ${totals.total} (Breakfast: ${totals.breakfast}, Lunch: ${totals.lunch}, Dinner: ${totals.dinner})`
      : "",

    ...scheduleLines,

    formData.breakfastTime
      ? `Breakfast time: ${formData.breakfastTime}`
      : "",

    formData.lunchTime
      ? `Lunch time: ${formData.lunchTime}`
      : "",

    formData.dinnerTime
      ? `Dinner time: ${formData.dinnerTime}`
      : "",
  ]
    .filter(Boolean)
    .join("; ");
}


function buildScheduleSummary(formData) {
  return [
    formData.arrivalTime
      ? `Arrival: ${formData.arrivalTime}`
      : "",

    formData.departureTime
      ? `Departure: ${formData.departureTime}`
      : "",

    buildMealsSummary(formData),
  ]
    .filter(Boolean)
    .join("\n");
}




// Outside the component so the React compiler doesn't treat it as a render-time call.
function createBookingId() {
  return window.crypto?.randomUUID?.() || String(Date.now());
}

/* =========================================================
   COMPONENT
========================================================= */

export default function CreateBooking({
  initialInquiry = null,
  isDevMode = false,
  staffUsers = [],

  existingBooking = null,

  onBookingCreated,
  onBookingUpdated,

  embedded = false,
  occupancyRecords = [],

  // A saved draft to continue ({ id, form, updatedAt }), from Draft Bookings.
  draft = null,
}) {

  const isEditMode = Boolean(existingBooking);

  const [formData, setFormData] = useState(() => {
    if (existingBooking) {
      return createExistingBookingFormState(
        existingBooking
      );
    }

    if (draft) {
      // Newer form fields a draft predates start blank; the draft's own values win.
      const draftFields = { ...(draft.form || {}) };
      delete draftFields.hostName;
      return { ...createInitialFormState(), ...draftFields };
    }

    return createInitialFormState(
      initialInquiry
    );
  });

  // Kept out of formData so it is not copied into rentalFormDetails; it lives in the assignments.
  const [hostName, setHostName] = useState(() =>
    draft ? String(draft.form?.hostName || "") : getBookingHost(existingBooking)
  );

  // What was last saved (or loaded), to tell whether the form has unsaved changes.
  const [savedState, setSavedState] = useState(() => JSON.stringify([formData, hostName]));
  const hasUnsavedChanges = JSON.stringify([formData, hostName]) !== savedState;

  /*
    The draft this form saves to: its id (which the booking keeps) and the
    version last loaded or saved here, so two people editing one draft
    can't overwrite each other. Null until the form is saved as a draft.
    Existing bookings and forms started from an inquiry never become drafts.
  */
  const [savedDraft, setSavedDraft] = useState(() =>
    draft ? { id: draft.id, updatedAt: draft.updatedAt } : null
  );
  const canSaveDraft = !isEditMode && !initialInquiry;
  const [draftNotice, setDraftNotice] = useState("");

  const missingFields = isEditMode ? [] : getMissingBookingFields(formData);
  const missingKeys = new Set(missingFields.map((field) => field.key));
  // Highlighted on request (on by default for a draft), and after a save attempt the form refused.
  const [showMissing, setShowMissing] = useState(Boolean(draft));
  const missingClass = (key) =>
    (showMissing || validationErrors.length > 0) && missingKeys.has(key) ? " is-missing" : "";

  const toggleShowMissing = () => {
    if (showMissing) {
      setShowMissing(false);
      return;
    }
    // Render the highlights first so there is something to scroll to.
    flushSync(() => setShowMissing(true));
    document
      .querySelector(".rental-form .is-missing")
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  /*
    Leaving with unsaved changes asks first: closing or reloading the tab,
    and the sidebar links (which would unmount this form).
    shortcut: browser Back is not caught (BrowserRouter has no navigation blocker); add one if staff lose work that way.
  */
  useEffect(() => {
    if (isEditMode || !hasUnsavedChanges) return undefined;

    const warnBeforeUnload = (event) => {
      event.preventDefault();
      event.returnValue = "";
    };
    const confirmSidebarLeave = (event) => {
      if (!event.target?.closest?.(".sidebar-link")) return;
      if (window.confirm("This booking form has changes that aren't saved. Leave without saving?")) return;
      event.preventDefault();
      event.stopPropagation();
    };

    window.addEventListener("beforeunload", warnBeforeUnload);
    document.addEventListener("click", confirmSidebarLeave, true);
    return () => {
      window.removeEventListener("beforeunload", warnBeforeUnload);
      document.removeEventListener("click", confirmSidebarLeave, true);
    };
  }, [isEditMode, hasUnsavedChanges]);

  /*
    A new booking keeps one id until it saves (INT-01), so pressing Save
    again after a lost response hits the existing row instead of adding a
    copy. A website inquiry always gives the same id, so two tabs
    converting it cannot both create a booking.
  */
  const newBookingIdRef = useRef("");
  const getNewBookingId = () => {
    if (!newBookingIdRef.current) {
      newBookingIdRef.current =
        initialInquiry?.sourceSheet === "Guest Web Form" && initialInquiry?.id
          ? `web-inquiry-${initialInquiry.id}`
          : createBookingId();
    }
    return newBookingIdRef.current;
  };

  const [wasSubmitted, setWasSubmitted] =
    useState(false);

  const [isSubmitting, setIsSubmitting] =
    useState(false);

  const [submitError, setSubmitError] =
    useState("");

  const [validationErrors, setValidationErrors] =
    useState([]);

  const mealTotals =
    getMealTotals(formData);

  const handleChange = (event) => {
    const {
      name,
      value,
    } = event.target;

    setFormData((current) => {
      const updatedForm = {
        ...current,
        [name]: value,
      };

      /*
        Keep the nights field synchronized with
        arrival/departure dates.
      */
      if (
        name === "startDate" ||
        name === "endDate"
      ) {
        updatedForm.numberOfNights =
          getNumberOfNightsBetweenDates(
            updatedForm.startDate,
            updatedForm.endDate
          );
      }

      return updatedForm;
    });
  };



  const handlePhoneChange = (event) => {
    const { name, value } = event.target;

    const formattedPhone =
      formatPhoneNumberInput(value);

    setFormData((current) => ({
      ...current,
      [name]: formattedPhone,
    }));
  };





  const handleMealToggle = (
    date,
    mealKey
  ) => {
    setFormData((current) => {
      const currentDay =
        current.mealSchedule?.[date] || {
          breakfast: false,
          lunch: false,
          dinner: false,
        };

      return {
        ...current,

        mealSchedule: {
          ...current.mealSchedule,

          [date]: {
            ...currentDay,

            [mealKey]:
              !currentDay[mealKey],
          },
        },
      };
    });
  };

  /*
    "Lodging not known yet": clears any buildings entered (after asking), so
    the saved booking holds no lodging and says it isn't known rather than
    looking unassigned by mistake.
  */
  const handleToggleLodgingUnknown = () => {
    if (formData.lodgingUnknown) {
      setFormData((current) => ({ ...current, lodgingUnknown: false }));
      return;
    }
    const entered = LODGING_FORM_FIELDS.filter(
      ({ name }) => String(formData[name] || "").trim() || formData.lodgingCountUnknown?.[name]
    );
    if (
      entered.length &&
      !window.confirm(
        `Mark lodging as not known yet? This clears what's entered for ${entered.map((building) => building.label).join(", ")}.`
      )
    ) {
      return;
    }
    setFormData((current) => ({
      ...current,
      ...Object.fromEntries(LODGING_FORM_FIELDS.map(({ name }) => [name, ""])),
      lodgingCountUnknown: Object.fromEntries(LODGING_FORM_FIELDS.map(({ name }) => [name, false])),
      lodgingUnknown: true,
    }));
  };

  // Not offered once the Housing tab has room detail this form can't clear.
  const canMarkLodgingUnknown =
    formData.lodgingUnknown || !hasLodgingRoomDetail(existingBooking?.rentalFormDetails);

  const handleFillTestData = () => {
    setFormData({
      ...createInitialFormState(),
      ...TEST_BOOKING_DATA,
    });

    setWasSubmitted(false);
    setSubmitError("");
  };


  /*
    Saves whatever has been entered, complete or not, without any booking
    validation: nothing here creates a booking. Values are kept exactly as
    typed; missing ones stay empty.
  */
  const handleSaveDraft = async () => {
    if (!canSaveDraft || isSubmitting) return;

    try {
      setIsSubmitting(true);
      setSubmitError("");
      setWasSubmitted(false);
      setDraftNotice("");

      const draftId = savedDraft ? savedDraft.id : getNewBookingId();
      const saved = await saveDraftWithClient(supabase, {
        id: draftId,
        form: { ...formData, hostName },
        updatedAt: savedDraft?.updatedAt || "",
      });

      setSavedDraft({ id: saved.id, updatedAt: saved.updatedAt });
      setShowMissing(true);
      setSavedState(JSON.stringify([formData, hostName]));
      setValidationErrors([]);
      setDraftNotice(
        missingFields.length
          ? `Draft saved. Still needed before it can become a booking: ${missingFields.map((field) => field.label).join(", ")}.`
          : "Draft saved. Everything required is filled in, so you can complete the booking whenever you're ready."
      );
    } catch (error) {
      console.error("Could not save draft booking:", error);
      // The form keeps every value the user typed.
      setSubmitError(
        error?.code
          ? getBookingSaveErrorMessage(error)
          : "The draft could not be saved. Please try again."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    const errors = validateRequiredBookingFields(formData);

    if (errors.length > 0) {
      setValidationErrors(errors);
      setDraftNotice("");
      return;
    }

    setValidationErrors([]);

    try {
      setIsSubmitting(true);
      setSubmitError("");
      setWasSubmitted(false);
      setDraftNotice("");

      const approxGuestBreakdownTotal =
        getGuestTotal(
          formData.approxAdultGuests,
          formData.approxChildrenUnder3,
          formData.approxChildren3to17
        );


      /*
        Prefer a real adult + child breakdown.

        If staff has not entered that yet,
        keep the original estimated total
        from the inquiry spreadsheet.
      */
      const approxGuestTotal =
        approxGuestBreakdownTotal ||
        String(
          formData.approxTotalGuests || ""
        ).trim();


      const actualGuestTotal =
        getGuestTotal(
          formData.actualAdultGuests,
          formData.actualChildrenUnder3,
          formData.actualChildren3to17
        );

      const calculatedMealTotals =
        getMealTotals(formData);

      const mealScheduleBounds =
        getMealScheduleBounds(formData);

      const dayCamperCount =
        Number(formData.dayCamperCount || 0);

      const dayCamperMeals =
        Number(formData.dayCamperMeals || 0);

      const dayCamperMealServings =
        dayCamperCount * dayCamperMeals;

      const dayCamperCamperDays =
        dayCamperMealServings * 0.2;

      const attendeeCount =
        actualGuestTotal ||
        approxGuestTotal;

      const lodgingSave =
        getLodgingSaveValues(formData, existingBooking);

      const lodgingSummary =
        lodgingSave.summary;

      const mealsSummary =
        buildMealsSummary(formData);

      const allergiesSummary =
        buildAllergiesSummary(formData);

      const scheduleSummary =
        buildScheduleSummary(formData);

            const linenSummary = buildLinenSummary(
        formData.linenOption,
        formData.linenSets,
        formData.linenPieces
      );

      /*
        Noon UTC keeps a date from accidentally
        displaying one day earlier due to timezone conversion.
      */
      const submittedAt =
        formData.inquiryDate
          ? `${formData.inquiryDate}T12:00:00.000Z`
          : existingBooking?.submittedAt ||
            new Date().toISOString();

      const bookingToSave = {
        /*
          In edit mode preserve everything already
          attached to this booking, such as:
            - portal data
            - checklist data
            - assignments
            - imported metadata
            - existing ID
        */
        ...(existingBooking || {}),

        id:
          existingBooking?.id ||
          getNewBookingId(),

        sourceType:
          existingBooking?.sourceType ||
          "Staff Booking",

        detectedImportType:
          existingBooking?.detectedImportType ||
          "Staff Booking",

        submittedAt,

        programLogisticsAssignments:
          withBookingHost(existingBooking, hostName),

        organizationName:
          formData.organizationName.trim(),

        contactName:
          formData.contactName.trim(),

        name:
          formData.contactName.trim(),

        email:
          formData.email.trim(),

        phone:
          formData.phone.trim(),

        startDate:
          formData.startDate,

        endDate:
          formData.endDate,

        desiredDatesText:
          formData.startDate && formData.endDate
            ? `${formData.startDate} - ${formData.endDate}`
            : formData.startDate || "",

        attendeeCount,
        groupSize: attendeeCount,

        retreatType:
          formData.retreatType,

        /*
          A booking entered by staff is a real booking, whether or not a
          contract has gone out (Q-007, Q-015). Contract, deposit and other
          progress is tracked in the guest portal.
        */
        status:
          isEditMode
            ? existingBooking?.status || "Confirmed"
            : "Confirmed",

        waitlist:
          isEditMode
            ? existingBooking?.waitlist || "No"
            : "No",

        // Once Housing owns lodging the label follows the summary (AUDIT-007).
        // New bookings take the summary too, so no reader sees "Unassigned" beside real lodging.
        roomName:
          !existingBooking ||
          isHousingAuthoritative(existingBooking) ||
          !existingBooking.roomName ||
          existingBooking.roomName === "Unassigned"
            ? lodgingSummary || "Unassigned"
            : existingBooking.roomName,

        buildingsRooms:
          lodgingSummary,

        meals:
          mealsSummary,

        activities:
          formData.activities
            .filter(
              (activity) =>
                activity.date ||
                activity.time ||
                activity.activity
            ),

        facilities:
          formData.facilities
            .filter(
              (facility) =>
                facility.date ||
                facility.time ||
                facility.task ||
                facility.assignedTo ||
                facility.notes
            ),

        linenSets:
          linenSummary,

        nights:
          formData.numberOfNights,

        mealCount:
          String(calculatedMealTotals.total),

        minPayingGuests:
          formData.minimumGuarantee,

        maxPayingGuests:
          formData.maximumGuarantee,

        guestRate:
          formData.adultRateQuoted,

        deposit:
          formData.depositAmount,

        depositReceived:
          formData.depositReceivedDate,

        schedule:
          scheduleSummary,

        inquiryAddress:
          formData.mailingAddress.trim(),

        foodAllergies:
          allergiesSummary,

                // Operational notes; meal notes stay with the meals (AUDIT-040).
        needToKnow:
          existingBooking?.needToKnow &&
          existingBooking.needToKnow !== existingBooking?.rentalFormDetails?.mealNotes
            ? existingBooking.needToKnow
            : "",

        notes:
          formData.notes.trim(),

        /*
          Preserve every field from this detailed
          staff form inside raw_data.
        */
        rentalFormDetails: {
          /*
            Preserve anything that may have previously
            existed but is not currently represented
            by the form.
          */
          ...(
            existingBooking?.rentalFormDetails ||
            {}
          ),

          /*
            Then overwrite it with the newly edited
            field values.
          */
          ...formData,

          // Keep the Housing tab's used/unused marks in step with edits here.
          ...(lodgingSave.housingUsage
            ? { housingUsage: lodgingSave.housingUsage }
            : {}),

          // Saved as housingUsage above; the form rebuilds it from there.
          lodgingCountUnknown: undefined,

          /* Optional secondary contact, saved with the booking details. */
          secondaryContactName:
            formData.secondaryContactName.trim(),

          secondaryContactPhone:
            formData.secondaryContactPhone.trim(),

          secondaryContactEmail:
            formData.secondaryContactEmail.trim(),

          /*
            Simple day-camper inputs. The derived values are stored
            for reporting, but are not shown in this form.
          */
          dayCamperCount:
            String(formData.dayCamperCount || ""),

          dayCamperMeals:
            String(formData.dayCamperMeals || ""),

          dayCamperMealServings,
          dayCamperCamperDays,

          /* Remove the earlier temporary row-based format. */
          dayCampers: undefined,
          dayCamperTotals: undefined,

          numberOfMeals:
            String(
              calculatedMealTotals.total
            ),

          firstMeal:
            mealScheduleBounds.firstMeal,

          lastMeal:
            mealScheduleBounds.lastMeal,
        },
      };

      /*
        Status and waitlist change only when staff pick a different
        classification; the pair is mirrored in rentalFormDetails.
      */
      if (isEditMode) {
        const classified =
          applyBookingClassification(
            bookingToSave,
            formData.classification
          );

        Object.assign(bookingToSave, {
          status: classified.status,
          waitlist: classified.waitlist,
          rentalFormDetails: {
            ...(classified.rentalFormDetails || bookingToSave.rentalFormDetails),
          },
        });
      }

      bookingToSave.rentalFormDetails.status =
        bookingToSave.status;
      bookingToSave.rentalFormDetails.waitlist =
        bookingToSave.waitlist;
      delete bookingToSave.rentalFormDetails.classification;


      // Rooms already held, or buildings over capacity, on these nights (hidden hosting included).
      const lodgingWarnings = getLodgingSaveWarnings(bookingToSave, occupancyRecords);
      if (
        lodgingWarnings.length &&
        !window.confirm(
          `Lodging problems on some of these nights:\n\n${lodgingWarnings.join("\n")}\n\nSave anyway?`
        )
      ) {
        return;
      }

      let savedBooking;

      if (savedDraft) {
        // Removes the draft and creates the booking under its id, in one transaction.
        savedBooking =
          await completeDraftWithClient(
            supabase,
            savedDraft,
            bookingToSave
          );
      } else if (
        isEditMode &&
        onBookingUpdated
      ) {
        savedBooking =
          await onBookingUpdated(
            bookingToSave
          );
      } else {
        savedBooking =
          await saveBooking(
            bookingToSave
          );
      }

      // Id only: the full record includes the guest portal token (INT-18).
      console.log(
        isEditMode
          ? "Updated guest group:"
          : "Saved guest group:",
        savedBooking?.id
      );


      /*
        EDIT MODE
      */
      if (isEditMode) {
        setWasSubmitted(true);

        /*
          Reload the state from the saved record
          so everything reflects the canonical
          saved values.
        */
        if (savedBooking) {
          const savedForm = createExistingBookingFormState(savedBooking);
          setFormData(savedForm);
          setSavedState(JSON.stringify([savedForm, hostName]));
        }

        return;
      }


      /*
        CREATE MODE
      */
      onBookingCreated?.(
        savedBooking
      );

      // The form resets for another booking, which needs its own id.
      newBookingIdRef.current = "";
      setSavedDraft(null);
      setWasSubmitted(true);

      const blankForm = createInitialFormState();
      setFormData(blankForm);
      setHostName("");
      setSavedState(JSON.stringify([blankForm, ""]));

    } catch (error) {
      console.error(
        "Could not save guest group:",
        error
      );

      // The form keeps every value the user typed.
      setSubmitError(
        error?.code
          ? getBookingSaveErrorMessage(error)
          : "The guest group could not be saved. Please try again."
      );
    } finally {
      setIsSubmitting(false);
    }
  };


  return (
    <main
      className={`rental-page ${
        embedded
          ? "rental-page-embedded"
          : ""
      }`}
    >
      <section className="rental-card">

        {/* =====================================================
            HEADER
        ===================================================== */}

        <header className="rental-header">
          <p className="rental-eyebrow">
            {/* Toah Nipi Christian Retreat Center */}
          </p>

          <h1>
            {isEditMode
              ? "Edit Booking Details"
              : savedDraft
                ? "Draft Booking"
                : "Staff Facing: Group Booking Form"}
          </h1>

          {savedDraft && (
            <span className="draft-badge">Draft: not a booking yet</span>
          )}

            {/*
              Test data only in Dev Mode, and never on a form opened from an
              inquiry, where it would replace the real group's details
              (AUDIT-044).
            */}
            {!isEditMode && isDevMode && !initialInquiry && (
              <button
                className="rental-test-data-button"
                type="button"
                onClick={handleFillTestData}
              >
                Fill Test Data
              </button>
            )}

        </header>

        {initialInquiry && (
          <div className="rental-inquiry-prefill-notice" data-tutorial-target="booking-form-prefill">
            <FaInfoCircle />

            <div>
              <strong>
                Booking started from an existing inquiry
              </strong>

              <p>
                Information from{" "}
                <b>
                  {initialInquiry.organizationName}
                </b>{" "}
                has been copied into this form.
                Review the requested dates and estimated
                guest count before saving.
              </p>

              <div className="rental-inquiry-prefill-details">
                {initialInquiry.desiredDatesText && (
                  <span>
                    <small>Requested Dates</small>
                    <strong>
                      {initialInquiry.desiredDatesText}
                    </strong>
                  </span>
                )}

                {initialInquiry.attendeeCount && (
                  <span>
                    <small>Estimated Size</small>
                    <strong>
                      {initialInquiry.attendeeCount}
                    </strong>
                  </span>
                )}

                {initialInquiry.inquiryDisposition && (
                  <span>
                    <small>Inquiry Status</small>
                    <strong>
                      {initialInquiry.inquiryDisposition}
                    </strong>
                  </span>
                )}
              </div>
            </div>
          </div>
        )}


        {/* =====================================================
            MESSAGES
        ===================================================== */}

        {wasSubmitted && (
          <div className="success-message">
            <FaCheckCircle />

            <div>
              <strong>
                {isEditMode
                  ? "Booking updated."
                  : "Guest group saved."}
              </strong>

              <span>
                {isEditMode
                  ? "Your changes have been saved."
                  : "The booking has been added to the staff dashboard."}
              </span>

            </div>
          </div>
        )}

        {draftNotice && (
          <div className="success-message" role="status">
            <FaCheckCircle />

            <div>
              <strong>{draftNotice}</strong>
              <span>
                Drafts don't appear on the calendar, reports or guest portal, and don't hold any lodging. Find it later under Draft Bookings.
              </span>
            </div>
          </div>
        )}

        {validationErrors.length > 0 && (
          <div className="rental-error-message">

            <FaExclamationTriangle />

            <div>
              <strong>
                Please complete the required fields:
              </strong>

              <ul>
                {validationErrors.map((error) => (
                  <li key={error}>
                    {error}
                  </li>
                ))}
              </ul>

              {canSaveDraft && (
                <span>
                  Don't have these details yet? Use Save as Draft to keep what you've entered and finish it later.
                </span>
              )}
            </div>

          </div>
        )}


        {submitError && (
          <div className="rental-error-message">
            <FaExclamationTriangle />

            <div>
              <strong>Could not save booking.</strong>
              <span>{submitError}</span>
            </div>
          </div>
        )}


        <form
          className="rental-form"
          onSubmit={handleSubmit}
          data-tutorial-unsaved={hasUnsavedChanges ? "the booking form" : undefined}
        >

          {/* ===================================================
              GROUP INFORMATION
          =================================================== */}

          <section className="rental-form-section" data-tutorial-target="booking-form-details">
            <header className="rental-section-header">
              <div className="rental-section-icon">
                <FaUsers />
              </div>

              <div>
                <h2>Guest Group</h2>

                {/* <p>
                  Group and primary contact information.
                </p> */}
              </div>
            </header>


            <div className="rental-section-body">
              <HostSelect value={hostName} staffUsers={staffUsers} onChange={setHostName} />

              <label className="rental-personal-retreat-toggle">
                <input
                  type="checkbox"
                  checked={isPersonalRetreatType(formData.retreatType)}
                  onChange={(event) =>
                    setFormData((current) => ({
                      ...current,
                      retreatType: event.target.checked ? "Personal Retreat" : "",
                    }))
                  }
                />
                <span>Personal Retreat</span>
              </label>

              <div className="rental-field-grid">

                <label className={`rental-field rental-field-full${missingClass("organizationName")}`}>
                  <span>Guest Group Name *</span>

                  <input
                    type="text"
                    name="organizationName"
                    value={formData.organizationName}
                    onChange={handleChange}
                    placeholder="Example: Community Bible Church"
                    required
                    data-tutorial-target="booking-form-group-name"
                  />
                </label>

                <label className={`rental-field${missingClass("contactName")}`}>
                  <span>Primary Contact *</span>

                  <input
                    type="text"
                    name="contactName"
                    value={formData.contactName}
                    onChange={handleChange}
                    placeholder="Contact person's name"
                    required
                    data-tutorial-target="booking-form-contact"
                  />
                </label>


                <label className={`rental-field${missingClass("retreatType")}`}>
                  <span>Retreat Type *</span>

                  <select
                    name="retreatType"
                    value={formData.retreatType}
                    onChange={handleChange}
                    required
                    data-tutorial-target="booking-form-retreat-type"
                  >
                    <option value="">
                      Select retreat type
                    </option>

                    {formData.retreatType &&
                      !retreatTypes.includes(
                        formData.retreatType
                      ) && (
                        <option value={formData.retreatType}>
                          Existing value: {formData.retreatType}
                        </option>
                      )}

                    {retreatTypes.map((retreatType) => (
                      <option
                        key={retreatType}
                        value={retreatType}
                      >
                        {retreatType}
                      </option>
                    ))}
                  </select>
                </label>


                <div className="rental-stay-schedule rental-field-full">

                  {/* ARRIVAL */}
                  <div className="rental-stay-schedule-group">
                    <span className="rental-stay-schedule-title">
                      Arrival
                    </span>

                    <div className="rental-stay-schedule-fields">

                      <label className={`rental-field${missingClass("startDate")}`}>
                        <span>Date *</span>

                        <input
                          type="date"
                          name="startDate"
                          required
                          value={formData.startDate}
                          onChange={handleChange}
                          data-tutorial-target="booking-form-arrival"
                        />
                      </label>


                      <label className="rental-field">
                        <span>Time</span>

                        <TimeField
                          name="arrivalTime"
                          value={formData.arrivalTime}
                          onChange={(value) => handleChange({ target: { name: "arrivalTime", value } })}
                        />
                      </label>

                    </div>
                  </div>


                  {/* DEPARTURE */}
                  <div className="rental-stay-schedule-group">
                    <span className="rental-stay-schedule-title">
                      Departure
                    </span>

                    <div className="rental-stay-schedule-fields">

                      <label className={`rental-field${missingClass("endDate")}`}>
                        <span>Date *</span>

                        <input
                          type="date"
                          name="endDate"
                          data-tutorial-target="booking-form-departure"
                          value={formData.endDate}
                          onChange={handleChange}
                        />
                      </label>


                      <label className="rental-field">
                        <span>Time</span>

                        <TimeField
                          name="departureTime"
                          value={formData.departureTime}
                          onChange={(value) => handleChange({ target: { name: "departureTime", value } })}
                        />
                      </label>

                    </div>
                  </div>

                </div>


                <label className="rental-field">
                  <span>Phone</span>

                  <input
                    type="tel"
                    name="phone"
                    value={formData.phone}
                    onChange={handlePhoneChange}
                    placeholder="XXX-XXX-XXXX"
                    inputMode="numeric"
                    autoComplete="tel"
                    pattern="[0-9]{3}-[0-9]{3}-[0-9]{4}"
                    title="Enter a 10-digit phone number"
                  />
                </label>


                <label className="rental-field">
                  <span>Email</span>

                  <input
                    type="email"
                    name="email"
                    value={formData.email}
                    onChange={handleChange}
                    placeholder="name@example.com"
                  />
                </label>


                <label className="rental-field rental-field-full">
                  <span>Mailing Address</span>

                  <input
                    type="text"
                    name="mailingAddress"
                    value={formData.mailingAddress}
                    onChange={handleChange}
                    placeholder="Street, city, state, ZIP"
                  />
                </label>

              </div>

              <div className="rental-subsection">
                <h3>{getSecondaryContactLabel(formData.retreatType)} (Optional)</h3>

                <div className="rental-field-grid">
                  <label className="rental-field rental-field-full">
                    <span>{getSecondaryContactLabel(formData.retreatType)} Name</span>

                    <input
                      type="text"
                      name="secondaryContactName"
                      value={formData.secondaryContactName}
                      onChange={handleChange}
                      autoComplete="section-secondary name"
                      placeholder="Additional contact person's name"
                    />
                  </label>

                  <label className="rental-field">
                    <span>{getSecondaryContactLabel(formData.retreatType)} Phone</span>

                    <input
                      type="tel"
                      name="secondaryContactPhone"
                      value={formData.secondaryContactPhone}
                      onChange={handlePhoneChange}
                      placeholder="XXX-XXX-XXXX"
                      inputMode="numeric"
                      autoComplete="section-secondary tel"
                      pattern="[0-9]{3}-[0-9]{3}-[0-9]{4}"
                      title="Enter a 10-digit phone number"
                    />
                  </label>

                  <label className="rental-field">
                    <span>{getSecondaryContactLabel(formData.retreatType)} Email</span>

                    <input
                      type="email"
                      name="secondaryContactEmail"
                      value={formData.secondaryContactEmail}
                      onChange={handleChange}
                      autoComplete="section-secondary email"
                      placeholder="name@example.com"
                    />
                  </label>
                </div>
              </div>
            </div>
          </section>


          {/* ===================================================
              GUEST INFORMATION
          =================================================== */}

          <section className="rental-form-section">
            <header className="rental-section-header">
              <div className="rental-section-icon">
                <FaUsers />
              </div>

              <div>
                <h2>Guest Information</h2>

                {/* <p>
                  Attendance, guarantees, rates,
                  and stay information.
                </p> */}
              </div>
            </header>


            <div className="rental-section-body">

              <div className={`rental-subsection${missingClass("guestCount")}`} data-tutorial-target="booking-form-guests">
                <h3>Approximate Guests</h3>

                <div className="rental-field-grid rental-approx-guests-grid">

                  <label className="rental-field rental-field-full">
                    <span>
                      <FaUsers className="rental-field-label-icon" />
                      Estimated Total Guests
                    </span>

                    <input
                      type="text"
                      name="approxTotalGuests"
                      value={
                        formData.approxTotalGuests
                      }
                      onChange={handleChange}
                      placeholder="Total estimated group size"
                    />
                  </label>

                  <label className="rental-field">
                    <span>
                      <FaUser className="rental-field-label-icon" />
                      Adults
                    </span>

                    <input
                      type="number"
                      min="0"
                      name="approxAdultGuests"
                      value={formData.approxAdultGuests}
                      onChange={handleChange}
                    />
                  </label>


                  <label className="rental-field">
                    <span>
                      <FaChild className="rental-field-label-icon" />
                      Under 3
                    </span>

                    <input
                      type="number"
                      min="0"
                      name="approxChildrenUnder3"
                      value={formData.approxChildrenUnder3}
                      onChange={handleChange}
                    />
                  </label>


                  <label className="rental-field">
                    <span>
                      <FaChild className="rental-field-label-icon" />
                      Ages 3–17
                    </span>

                    <input
                      type="number"
                      min="0"
                      name="approxChildren3to17"
                      value={formData.approxChildren3to17}
                      onChange={handleChange}
                    />
                  </label>


                  <label className="rental-field">
                    <span>
                      <FaUserMinus className="rental-field-label-icon" />
                      Min Guarantee
                    </span>

                    <input
                      type="number"
                      min="0"
                      name="minimumGuarantee"
                      value={formData.minimumGuarantee}
                      onChange={handleChange}
                    />
                  </label>

                  <label className="rental-field">
                    <span>
                      <FaUserPlus className="rental-field-label-icon" />
                      Max Guarantee
                    </span>

                    <input
                      type="number"
                      min="0"
                      name="maximumGuarantee"
                      value={formData.maximumGuarantee}
                      onChange={handleChange}
                    />
                  </label>

                </div>
              </div>


              <div className="rental-subsection">
                <h3>Actual Guests</h3>

                <div className="rental-field-grid rental-actual-guests-grid">

                  <label className="rental-field">
                    <span>
                      <FaUser className="rental-field-label-icon" />
                      Adults
                    </span>

                    <input
                      type="number"
                      min="0"
                      name="actualAdultGuests"
                      value={formData.actualAdultGuests}
                      onChange={handleChange}
                    />
                  </label>


                  <label className="rental-field">
                    <span>
                      <FaChild className="rental-field-label-icon" />
                      Under 3
                    </span>

                    <input
                      type="number"
                      min="0"
                      name="actualChildrenUnder3"
                      value={formData.actualChildrenUnder3}
                      onChange={handleChange}
                    />
                  </label>


                  <label className="rental-field">
                    <span>
                      <FaChild className="rental-field-label-icon" />
                      Ages 3–17
                    </span>

                    <input
                      type="number"
                      min="0"
                      name="actualChildren3to17"
                      value={formData.actualChildren3to17}
                      onChange={handleChange}
                    />
                  </label>


                  <label className="rental-field">
                    <span>
                      <FaGlobeAmericas className="rental-field-label-icon" />

                      Ethnic Breakdown

                      <small>Optional</small>
                    </span>

                    <select
                      name="ethnicBreakdown"
                      value={formData.ethnicBreakdown}
                      onChange={handleChange}
                    >
                      {ethnicBreakdownOptions.map((option) => (
                        <option
                          value={option.value}
                          key={option.value}
                        >
                          {option.label}
                        </option>
                      ))}
                    </select>

                    {formData.ethnicBreakdown && (
                      <small className="ethnic-breakdown-help">
                        {
                          ethnicBreakdownOptions.find(
                            (option) =>
                              option.value === formData.ethnicBreakdown
                          )?.description
                        }
                      </small>
                    )}
                  </label>

                </div>
              </div>

              <div className="rental-subsection rental-day-campers-subsection">
                <h3>Day Campers</h3>

                <div className="rental-field-grid rental-day-campers-grid">
                  <label className="rental-field">
                    <span># of Day Campers</span>

                    <input
                      type="number"
                      min="0"
                      step="1"
                      name="dayCamperCount"
                      value={formData.dayCamperCount}
                      onChange={handleChange}
                      placeholder="0"
                    />
                  </label>

                  <label className="rental-field">
                    <span># of Meals per Camper</span>

                    <input
                      type="number"
                      min="0"
                      step="1"
                      name="dayCamperMeals"
                      value={formData.dayCamperMeals}
                      onChange={handleChange}
                      placeholder="0"
                    />
                  </label>
                </div>
              </div>


              <div className="rental-subsection">
                <h3>Rates & Stay</h3>

                <div className="rental-field-grid rental-field-grid-4">

                  <label className="rental-field">
                    <span>
                      {/* <FaDollarSign className="rental-field-label-icon" /> */}
                      Adult Rate Quoted
                    </span>

                    <div className="rental-currency-input">
                      <span className="rental-currency-symbol">
                        $
                      </span>

                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        name="adultRateQuoted"
                        value={formData.adultRateQuoted}
                        onChange={handleChange}
                      />
                    </div>
                  </label>


                  <label className="rental-field">
                    <span>
                      {/* <FaDollarSign className="rental-field-label-icon" /> */}
                      Child Rate Quoted
                    </span>

                    <div className="rental-currency-input">
                      <span className="rental-currency-symbol">
                        $
                      </span>

                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        name="childRateQuoted"
                        value={formData.childRateQuoted}
                        onChange={handleChange}
                      />
                    </div>
                  </label>


                  <label className="rental-field">
                    <span>
                      <FaMoon className="rental-field-label-icon" />
                      # of Nights
                    </span>

                    <input
                      type="number"
                      min="0"
                      name="numberOfNights"
                      value={formData.numberOfNights}
                      onChange={handleChange}
                    />
                  </label>


                  <label className="rental-field">
                    <span>
                      <FaUtensils className="rental-field-label-icon" />

                      # of Meals

                      <small>
                        Auto-calculated
                      </small>
                    </span>

                    <input
                      type="number"
                      min="0"
                      value={mealTotals.total}
                      readOnly
                    />
                  </label>

                </div>
              </div>

            </div>
          </section>


          {/* ===================================================
              INQUIRY + PAYMENT
              Contract, deposit and insurance progress lives only in the
              guest portal. Dates recorded here earlier are kept in the
              booking and shown read-only on the Overview.
          =================================================== */}

          <section className="rental-form-section">
            <header className="rental-section-header">
              <div className="rental-section-icon">
                <FaDollarSign />
              </div>

              <div>
                <h2>Inquiry & Payment</h2>

                <p>
                  Contract, deposit and insurance progress is tracked in the guest portal.
                </p>
              </div>
            </header>


            <div className="rental-section-body">
              <div className="rental-field-grid">

                  <label className="rental-field">
                    <span>Inquiry Date</span>

                    <input
                      type="date"
                      name="inquiryDate"
                      value={formData.inquiryDate}
                      onChange={handleChange}
                    />
                  </label>


                  <label className="rental-field">
                    <span>Deposit Amount</span>

                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      name="depositAmount"
                      value={formData.depositAmount}
                      onChange={handleChange}
                      placeholder="$"
                    />
                  </label>


                  <label className="rental-field rental-field-full">
                    <span>Payment Method</span>

                    <select
                      name="paymentMethod"
                      value={formData.paymentMethod}
                      onChange={handleChange}
                    >
                      <option value="">
                        Select payment method
                      </option>

                      {paymentMethods
                        .filter(Boolean)
                        .map((method) => (
                          <option
                            value={method}
                            key={method}
                          >
                            {method}
                          </option>
                        ))}
                    </select>
                  </label>

              </div>
            </div>
          </section>


          {/* ===================================================
              MEALS
          =================================================== */}

          <section className="rental-form-section">
            <header className="rental-section-header">
              <div className="rental-section-icon">
                <FaUtensils />
              </div>

              <div>
                <h2>Meals</h2>
                {/* <p>
                  Meal schedule, dietary needs,
                  and food service information.
                </p> */}
              </div>
            </header>


            <div className="rental-section-body">

              <div className="rental-subsection">
                {/* <h3>
                  <FaUtensils />
                  Meals
                </h3> */}

                <MealScheduleGrid
                  startDate={formData.startDate}
                  endDate={formData.endDate}
                  mealSchedule={formData.mealSchedule}
                  onToggle={handleMealToggle}
                />


                <div className="rental-field-grid rental-field-grid-3 rental-controlled-meal-times">

                  <label className="rental-field rental-controlled-select-field">
                    <span>Breakfast Time</span>

                    <select
                      name="breakfastTime"
                      value={formData.breakfastTime}
                      onChange={handleChange}
                    >
                      <option value="">
                        Select breakfast time
                      </option>

                      {formData.breakfastTime &&
                        !breakfastTimeOptions.some(
                          (option) =>
                            option.value ===
                            formData.breakfastTime
                        ) && (
                          <option
                            value={formData.breakfastTime}
                          >
                            Existing value:{" "}
                            {formatTimeOptionLabel(
                              formData.breakfastTime
                            )}
                          </option>
                        )}

                      {breakfastTimeOptions.map((option) => (
                        <option
                          key={option.value}
                          value={option.value}
                        >
                          {option.label}
                        </option>
                      ))}
                    </select>

                    <small className="rental-controlled-field-help">
                      6:00 AM–9:30 AM in 15-minute increments
                    </small>
                  </label>


                  <label className="rental-field rental-controlled-select-field">
                    <span>Lunch Time</span>

                    <select
                      name="lunchTime"
                      value={formData.lunchTime}
                      onChange={handleChange}
                    >
                      <option value="">
                        Select lunch time
                      </option>

                      {formData.lunchTime &&
                        !lunchTimeOptions.some(
                          (option) =>
                            option.value ===
                            formData.lunchTime
                        ) && (
                          <option
                            value={formData.lunchTime}
                          >
                            Existing value:{" "}
                            {formatTimeOptionLabel(
                              formData.lunchTime
                            )}
                          </option>
                        )}

                      {lunchTimeOptions.map((option) => (
                        <option
                          key={option.value}
                          value={option.value}
                        >
                          {option.label}
                        </option>
                      ))}
                    </select>

                    <small className="rental-controlled-field-help">
                      11:30 AM–1:30 PM in 15-minute increments
                    </small>
                  </label>


                  <label className="rental-field rental-controlled-select-field">
                    <span>Dinner Time</span>

                    <select
                      name="dinnerTime"
                      value={formData.dinnerTime}
                      onChange={handleChange}
                    >
                      <option value="">
                        Select dinner time
                      </option>

                      {formData.dinnerTime &&
                        !dinnerTimeOptions.some(
                          (option) =>
                            option.value ===
                            formData.dinnerTime
                        ) && (
                          <option
                            value={formData.dinnerTime}
                          >
                            Existing value:{" "}
                            {formatTimeOptionLabel(
                              formData.dinnerTime
                            )}
                          </option>
                        )}

                      {dinnerTimeOptions.map((option) => (
                        <option
                          key={option.value}
                          value={option.value}
                        >
                          {option.label}
                        </option>
                      ))}
                    </select>

                    <small className="rental-controlled-field-help">
                      5:00 PM–7:00 PM in 15-minute increments
                    </small>
                  </label>

                </div>


                <AllergyListField
                  allergies={formData.allergies}
                  onChange={(allergies) =>
                    setFormData((current) => ({ ...current, allergies }))
                  }
                >
                  <label className="rental-allergy-notes">
                    <span>Additional Allergy Notes</span>

                    <textarea
                      name="allergyNotes"
                      rows="3"
                      value={formData.allergyNotes}
                      onChange={handleChange}
                      placeholder="Severity, exceptions, cross-contamination concerns, or other details."
                    />
                  </label>
                </AllergyListField>

                <label className="rental-field">
                  <span>Other Meal Notes</span>

                  <textarea
                    name="mealNotes"
                    rows="3"
                    value={formData.mealNotes}
                    onChange={handleChange}
                    placeholder="Skipped meals, timing notes, food service details, etc."
                  />
                </label>

              </div>
            </div>
          </section>


          {/* ===================================================
              ACTIVITIES
          =================================================== */}

          <section className="rental-form-section">
            <header className="rental-section-header">
              <div className="rental-section-icon">
                <FaCalendarAlt />
              </div>

              <div>
                <h2>Activities</h2>
              </div>
            </header>

            <div className="rental-section-body">

              <ActivityListField
                activities={formData.activities}
                onChange={(activities) =>
                  setFormData((current) => ({ ...current, activities }))
                }
              >
                <label className="rental-allergy-notes">
                  <span>Activity Notes</span>

                  <textarea
                    name="activityNotes"
                    rows="3"
                    value={formData.activityNotes}
                    onChange={handleChange}
                    placeholder="Special instructions, equipment needs, or activity details."
                  />
                </label>

              </ActivityListField>

            </div>

          </section>




          {/* ===================================================
              FACILITIES
          =================================================== */}

          <section className="rental-form-section">
            <header className="rental-section-header">
              <div className="rental-section-icon">
                <FaUsers />
              </div>

              <div>
                <h2>Facilities</h2>
                <p>
                  Facility preparation tasks and assigned staff.
                </p>
              </div>
            </header>

            <div className="rental-section-body">

              <FacilityListField
                facilities={formData.facilities}
                staffUsers={staffUsers}
                onChange={(facilities) =>
                  setFormData((current) => ({ ...current, facilities }))
                }
              >
                <label className="rental-allergy-notes">
                  <span>Facility Notes</span>

                  <textarea
                    name="facilityNotes"
                    rows="3"
                    value={formData.facilityNotes}
                    onChange={handleChange}
                    placeholder="Special setup instructions, maintenance notes, or facility details."
                  />
                </label>

              </FacilityListField>
            </div>
          </section>


          {/* ===================================================
              LODGING
          =================================================== */}

          <section className="rental-form-section">
            <header className="rental-section-header">
              <div className="rental-section-icon">
                <FaBed />
              </div>

              <div>
                <h2>Lodging & Linens</h2>

                <p>
                  Guest assignments and linen requirements.
                </p>
              </div>
            </header>


            <div className="rental-section-body">

              <LodgingLinensFields
                values={formData}
                onChange={(name, value) =>
                  setFormData((current) => {
                    const next = { ...current, [name]: value };
                    // Typing a number means the number is known now.
                    if (Number(value) > 0 && current.lodgingCountUnknown?.[name]) {
                      next.lodgingCountUnknown = { ...current.lodgingCountUnknown, [name]: false };
                    }
                    return next;
                  })
                }
                onToggleUnknownCount={(name) =>
                  setFormData((current) => {
                    const turningOn = !current.lodgingCountUnknown?.[name];
                    return {
                      ...current,
                      // An unknown number replaces a typed one.
                      ...(turningOn ? { [name]: "" } : {}),
                      lodgingCountUnknown: { ...(current.lodgingCountUnknown || {}), [name]: turningOn },
                    };
                  })
                }
                onToggleLodgingUnknown={canMarkLodgingUnknown ? handleToggleLodgingUnknown : undefined}
              />

            </div>
          </section>

          {isEditMode && (
            <section className="rental-form-section">
              <header className="rental-section-header">
                <div className="rental-section-icon">
                  <FaFileContract />
                </div>

                <div>
                  <h2>
                    Booking
                  </h2>

                  <p>
                    Mark a cancellation or waitlist here. Contract, deposit and other progress is tracked in the guest portal.
                  </p>
                </div>
              </header>


              <div className="rental-section-body">
                <div className="rental-field-grid">

                  <label className="rental-field">
                    <span>Booking</span>

                    <select
                      name="classification"
                      value={
                        formData.classification ||
                        "booked"
                      }
                      onChange={handleChange}
                    >
                      {BOOKING_CLASSIFICATION_OPTIONS.map((option) => (
                        <option value={option.value} key={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>

                </div>
              </div>
            </section>
          )}


          {/* ===================================================
              NOTES
          =================================================== */}

          <section className="rental-form-section">
            <header className="rental-section-header">
              <div className="rental-section-icon">
                <FaFileContract />
              </div>

              <div>
                <h2>Additional Notes</h2>

                <p>
                  Other information staff should know.
                </p>
              </div>
            </header>


            <div className="rental-section-body">

              <label className="rental-field">
                <span>Booking Notes</span>

                <textarea
                  name="notes"
                  rows="6"
                  value={formData.notes}
                  onChange={handleChange}
                  placeholder="Special arrangements, accessibility needs, follow-up items, questions, or other information."
                />
              </label>

            </div>
          </section>


          {/* ===================================================
              SAVE
          =================================================== */}

          {canSaveDraft && missingFields.length > 0 && (savedDraft || hasUnsavedChanges) && (
            <p className="draft-still-needed" role="status">
              <strong>Still needed to create the booking:</strong>{" "}
              {missingFields.map((field) => field.label).join(", ")}
            </p>
          )}

          <div className="form-actions" data-tutorial-target="booking-form-save">
            {canSaveDraft && (
              <button
                className="draft-save-button"
                type="button"
                disabled={isSubmitting}
                onClick={handleSaveDraft}
                data-tutorial-guard
              >
                {savedDraft ? "Save Draft" : "Save as Draft"}
              </button>
            )}

            {canSaveDraft && (
              <button
                className="draft-show-missing-button"
                type="button"
                aria-pressed={showMissing && missingFields.length > 0}
                disabled={missingFields.length === 0}
                onClick={toggleShowMissing}
              >
                {missingFields.length === 0
                  ? "Nothing missing"
                  : showMissing
                    ? "Hide missing fields"
                    : `Show missing fields (${missingFields.length})`}
              </button>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              data-tutorial-guard
            >
              {isSubmitting
                ? "Saving..."
                : isEditMode
                  ? "Save Changes"
                  : savedDraft
                    ? "Complete Booking"
                    : "Save Guest Group"}
            </button>
          </div>

        </form>
      </section>
    </main>
  );
}
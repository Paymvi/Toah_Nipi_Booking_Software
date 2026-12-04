import { useEffect, useMemo, useState } from "react";
import { LODGING_CALENDAR_GROUPS } from "../constants/lodgingConstants";
import {
  describeLodgingAvailability,
  getBookingCalendarGroups,
  getBookingLodgingDisplayText,
} from "../utils/lodgingUtils";
import {
  CALENDAR_EXCEPTION_TOGGLES,
  RECORD_KIND,
  countsForLodgingOccupancy,
  getBookingDisplayState,
  getCalendarVisibilityKey,
  getConvertedInquiryIds,
  getRecordKind,
  isConvertedInquiry,
  isVisibleOnCalendar,
} from "../utils/bookingClassification";

import BookingCalendar from "../components/BookingCalendar";

import { monthNames } from "../constants/dashboardConstants";

import { getBookingOpenProps } from "../utils/bookingOpenProps";
import { formatDateRange, addDays, getStartOfWeek } from "../utils/dateUtils";
import { toDateKey, usePropertyToday } from "../utils/propertyToday";
import { BookingHostSelect } from "../components/HostSelect";
import { FaExternalLinkAlt, FaTimes } from "react-icons/fa";


const calendarViewOptions = [
  { value: "month", label: "Month", tutorialTarget: "calendar-view-month" },
  { value: "week", label: "Week", tutorialTarget: "calendar-view-week" },
  { value: "year", label: "Year", tutorialTarget: "calendar-view-year" },
];

// Inquiries hold no building, so they are off by default like cancelled groups.
const CALENDAR_SHOW_TOGGLES = [
  { key: "inquiry", label: "Show inquiries" },
  ...CALENDAR_EXCEPTION_TOGGLES,
];

const CALENDAR_EXCEPTION_STORAGE_KEY = "toahNipiCalendarShownExceptions";

function readCalendarExceptionToggles() {
  try {
    const stored = JSON.parse(
      localStorage.getItem(CALENDAR_EXCEPTION_STORAGE_KEY) || "{}"
    );
    return stored && typeof stored === "object" ? stored : {};
  } catch {
    return {};
  }
}

function writeCalendarExceptionToggles(value) {
  try {
    localStorage.setItem(
      CALENDAR_EXCEPTION_STORAGE_KEY,
      JSON.stringify(value)
    );
  } catch {
    // Storage unavailable (private window); the toggle still works for now.
  }
}

const isInquiryRecord = (booking) =>
  getRecordKind(booking) === RECORD_KIND.INQUIRY;

const yearDisplayViewOptions = [
  { value: "heatmap", label: "Heatmap" },
  { value: "cards", label: "Cards" },
];

const weekDayLabels = [
  "Sun",
  "Mon",
  "Tue",
  "Wed",
  "Thu",
  "Fri",
  "Sat",
];


function parseDateOnly(value) {
  if (!value) return null;

  const date = new Date(`${value}T00:00:00`);

  return Number.isNaN(date.getTime())
    ? null
    : date;
}


function getInquiryDateRange(inquiry) {
  const startDate = parseDateOnly(inquiry.startDate);

  const endDate =
    parseDateOnly(inquiry.endDate) ||
    startDate;

  if (!startDate) {
    return null;
  }

  return {
    startDate,
    endDate,
  };
}


function inquiryTouchesDate(inquiry, date) {
  const range = getInquiryDateRange(inquiry);

  if (!range) {
    return false;
  }

  return (
    range.startDate <= date &&
    range.endDate >= date
  );
}


function inquiryTouchesMonth(inquiry, year, month) {
  const range = getInquiryDateRange(inquiry);

  if (!range) {
    return false;
  }

  const monthStart = new Date(year, month, 1);
  const monthEnd = new Date(year, month + 1, 0);

  return (
    range.startDate <= monthEnd &&
    range.endDate >= monthStart
  );
}


function getHeatmapBuildingBucket(inquiry, selectedBuilding) {
  if (
    selectedBuilding !== "all" &&
    selectedBuilding !== "unassigned"
  ) {
    return selectedBuilding;
  }

  const assignedBuildings =
    getAssignedBuildingIds(inquiry);

  if (!assignedBuildings.length) {
    return "unassigned";
  }

  return assignedBuildings[0];
}


function getPrimaryHeatmapBucket(bucketCounts) {
  return Object.entries(bucketCounts)
    .sort((a, b) => b[1] - a[1])
    .find((entry) => entry[1] > 0)?.[0] || null;
}


function getHeatmapOpacity(count) {
  if (count <= 0) {
    return 0;
  }

  if (count >= 5) {
    return 1;
  }

  return 0.25 + count * 0.15;
}




function formatWeekRange(weekStart) {
  const weekEnd = addDays(weekStart,6);

  return `${weekStart.toLocaleDateString()} - ${weekEnd.toLocaleDateString()}`;
}

/*
  Building groups and matching come from the shared lodging rules
  (src/constants/lodgingConstants.js, src/utils/lodgingUtils.js), the same
  ones the Housing tab, Dashboard home and Reports use.
*/
const LODGING_BUILDINGS = LODGING_CALENDAR_GROUPS;

function getAssignedBuildingIds(booking) {
  return getBookingCalendarGroups(booking);
}


function bookingMatchesBuilding(booking, buildingId) {
  const assignedBuildingIds = getAssignedBuildingIds(booking);

  // This is the only calendar, so "All groups" includes groups with no building yet.
  if (buildingId === "all") {
    return true;
  }

  if (buildingId === "unassigned") {
    return assignedBuildingIds.length === 0;
  }

  return assignedBuildingIds.includes(buildingId);
}


function getBuildingLabel(buildingId) {
  if (buildingId === "all") {
    return "All groups";
  }

  if (buildingId === "unassigned") {
    return "Unassigned";
  }

  return (
    LODGING_BUILDINGS.find(
      (building) => building.id === buildingId
    )?.label || "Lodging"
  );
}

function getBuildingConfig(buildingId) {
  return LODGING_BUILDINGS.find(
    (building) => building.id === buildingId
  );
}


function getBookingBuildingSummary(booking) {
  const assignedBuildingIds = getAssignedBuildingIds(booking);

  if (!assignedBuildingIds.length) {
    return "Unassigned";
  }

  return assignedBuildingIds
    .map((buildingId) => getBuildingLabel(buildingId))
    .join(" + ");
}


export default function LodgingCalendarView({
  hiddenOccupancy = [],
  eyebrow = "Rentals & Events",
  calendarCells,
  datedInquiries,
  selectedMonthInquiries,
  selectedMonth,
  selectedYear,
  setSelectedMonth,
  setSelectedYear,
  goToCurrentMonth,
  goToPreviousMonth,
  goToNextMonth,
  getCalendarEventColor,
  onOpenBooking,
  onSaveBooking,
  staffUsers = [],
}) {
  const [selectedBuilding, setSelectedBuilding] =
    useState("all");

  // Clicking a bar asks: assign host or open booking. Read-only callers (no save) open directly.
  const [menuBookingId, setMenuBookingId] = useState("");
  const menuBooking = (datedInquiries || []).find((booking) => booking.id === menuBookingId);
  const openBarMenu = onSaveBooking ? setMenuBookingId : onOpenBooking;

  const [availabilityStartDate, setAvailabilityStartDate] =
    useState("");

  const [availabilityEndDate, setAvailabilityEndDate] =
    useState("");

  const [availabilitySummary, setAvailabilitySummary] =
    useState(null);

  const [availabilityError, setAvailabilityError] =
    useState("");

  const [calendarView, setCalendarView] =
      useState("month");

  const [yearDisplayView, setYearDisplayView] =
      useState("heatmap");

  const [selectedWeekStart, setSelectedWeekStart] =
    useState(() =>
      getStartOfWeek(new Date())
    );
  const propertyToday = usePropertyToday();

  /*
    Calendar rule (Q-005): bookings and waitlisted groups always show,
    archived visits never do. Inquiries and cancelled groups have toggles,
    remembered per browser. An inquiry that became a booking shows once.
  */
  const [shownExceptions, setShownExceptions] = useState(
    readCalendarExceptionToggles
  );

  const convertedInquiryIds = useMemo(
    () => getConvertedInquiryIds(datedInquiries || []),
    [datedInquiries]
  );

  const hasInquiries = useMemo(
    () => (datedInquiries || []).some(isInquiryRecord),
    [datedInquiries]
  );

  const safeDatedInquiries = useMemo(
    () =>
      (datedInquiries || []).filter(
        (booking) =>
          !isConvertedInquiry(booking, convertedInquiryIds) &&
          isVisibleOnCalendar(booking, shownExceptions) &&
          (!isInquiryRecord(booking) || Boolean(shownExceptions.inquiry))
      ),
    [datedInquiries, convertedInquiryIds, shownExceptions]
  );
  const safeSelectedMonthInquiries = useMemo(() => {
    const shownIds = new Set(safeDatedInquiries.map((booking) => booking.id));
    return (selectedMonthInquiries || []).filter((booking) =>
      shownIds.has(booking.id)
    );
  }, [selectedMonthInquiries, safeDatedInquiries]);

  const showToggleCounts = CALENDAR_SHOW_TOGGLES.reduce(
    (counts, toggle) => ({
      ...counts,
      [toggle.key]: (selectedMonthInquiries || []).filter(
        (booking) =>
          !isConvertedInquiry(booking, convertedInquiryIds) &&
          (toggle.key === "inquiry"
            ? isInquiryRecord(booking) && getCalendarVisibilityKey(booking) === ""
            : getCalendarVisibilityKey(booking) === toggle.key)
      ).length,
    }),
    {}
  );

  const toggleShown = (key) => {
    setShownExceptions((current) => {
      const next = { ...current, [key]: !current[key] };
      writeCalendarExceptionToggles(next);
      return next;
    });
  };


  const yearOptions = useMemo(() => {
    return Array.from(
      new Set([
        2025,
        2026,
        2027,
        2028,
        2029,
        2030,
        selectedYear,
      ])
    ).sort(
      (firstYear, secondYear) =>
        firstYear - secondYear
    );
  }, [selectedYear]);


  /*
  These are the bookings passed into BookingCalendar.

  BookingCalendar still handles:
  - date positioning
  - multi-day bars
  - overlap lanes
  - week splitting
  - tooltips

  This page only decides WHICH bookings it receives.
  */
  const filteredDatedInquiries = useMemo(() => {
    return safeDatedInquiries.filter((booking) =>
      bookingMatchesBuilding(
        booking,
        selectedBuilding
      )
    );
  }, [
    safeDatedInquiries,
    selectedBuilding,
  ]);


  /*
  Same filter, but limited to the currently selected month.
  Used by the agenda below the calendar.
  */
  const visibleMonthBookings = useMemo(() => {
    return safeSelectedMonthInquiries.filter(
      (booking) =>
        bookingMatchesBuilding(
          booking,
          selectedBuilding
        )
    );
  }, [
    safeSelectedMonthInquiries,
    selectedBuilding,
  ]);

  const selectedYearMonths = useMemo(() => {
    return monthNames.map((monthName, monthIndex) => ({
      monthName,
      monthIndex,
      inquiries: filteredDatedInquiries.filter((inquiry) =>
        inquiryTouchesMonth(
          inquiry,
          selectedYear,
          monthIndex
        )
      ),
    }));
  }, [
    filteredDatedInquiries,
    selectedYear,
  ]);

  const selectedWeekDays = useMemo(() => {

    return weekDayLabels.map(
      (dayLabel,index)=>{

        const date =
          addDays(
            selectedWeekStart,
            index
          );

        const inquiries =
          filteredDatedInquiries.filter(
            (booking)=>{

              const start =
                new Date(
                  booking.startDate + "T00:00:00"
                );

              const end =
                new Date(
                  (booking.endDate || booking.startDate)
                  + "T00:00:00"
                );


              return (
                start <= date &&
                end >= date
              );

            }
          );


        return {
          date,
          dayLabel,
          isToday: toDateKey(date) === propertyToday,
          inquiries,
        };

      }
    );

  },[
  filteredDatedInquiries,
  selectedWeekStart,
  propertyToday
  ]);

  const selectedYearHeatmapMonths = useMemo(() => {
      return monthNames.map((monthName, monthIndex) => {
        const daysInMonth = new Date(selectedYear, monthIndex + 1, 0).getDate();
        const leadingBlankDays = new Date(selectedYear, monthIndex, 1).getDay();
  
        const days = Array.from({ length: daysInMonth }, (_, dayOffset) => {
          const date = new Date(selectedYear, monthIndex, dayOffset + 1);
  
          const inquiries = filteredDatedInquiries.filter((inquiry) =>
            inquiryTouchesDate(inquiry, date)
          );
  
          const bucketCounts = inquiries.reduce(
            (counts, inquiry) => {
              const bucket = getHeatmapBuildingBucket(
                inquiry,
                selectedBuilding
              );

              return {
                ...counts,
                [bucket]: (counts[bucket] || 0) + 1,
              };
            },
            {}
          );
  
          const activeBuckets = Object.keys(bucketCounts).filter(
            (bucket) => bucketCounts[bucket] > 0
          );
  
          return {
            date,
            dayNumber: dayOffset + 1,
            inquiries,
            totalCount: inquiries.length,
            bucketCounts,
            activeBuckets,
            primaryBucket: getPrimaryHeatmapBucket(bucketCounts),
            heatOpacity: getHeatmapOpacity(inquiries.length),
          };
        });
  
        return {
          monthName,
          monthIndex,
          leadingBlankDays,
          days,
        };
      });
    }, [
      filteredDatedInquiries,
      selectedBuilding,
      selectedYear
    ]);


  function getHeatmapDayTitle(day) {
    const dateLabel = day.date.toLocaleDateString(undefined, {
      month: "long",
      day: "numeric",
      year: "numeric",
    });

    if (!day.totalCount) {
      return `${dateLabel}: No dated bookings`;
    }

    const bookingNames = day.inquiries
      .slice(0, 3)
      .map((inquiry) => inquiry.organizationName || "Unnamed booking")
      .join(", ");

    const moreText =
      day.totalCount > 3 ? `, +${day.totalCount - 3} more` : "";

    return `${dateLabel}: ${day.totalCount} dated booking${
      day.totalCount === 1 ? "" : "s"
    } — ${bookingNames}${moreText}`;
  }

  function openMonthFromYearView(monthIndex) {
    setSelectedMonth(monthIndex);
    setCalendarView("month");
  }



  /*
  Counts shown inside each building toggle.

  The counts change as the selected month changes.
  */
  const buildingOptions = useMemo(() => {
      
    const options = [
      {
        id: "all",
        label: "All groups",
        colorClass: "lodging-all",
      },

      ...LODGING_BUILDINGS,

      {
        id: "unassigned",
        label: "Unassigned",
        colorClass: "lodging-unassigned",
      },
    ];

    return options.map((option) => ({
      ...option,

      count: safeSelectedMonthInquiries.filter(
        (booking) =>
          bookingMatchesBuilding(
            booking,
            option.id
          )
      ).length,
    }));
  }, [safeSelectedMonthInquiries]);


  const selectedBuildingLabel =
    getBuildingLabel(selectedBuilding);


  function getLodgingCalendarEventLabel(booking) {
    const organizationName =
      booking.organizationName ||
      "Unnamed Organization";

    /*
    When viewing all buildings, include the building
    names directly on the event bar.

    When looking at one building, repeating "Bethel"
    on every booking bar would just create noise.
    */
    if (selectedBuilding === "all") {
      return `${organizationName} · ${getBookingBuildingSummary(
        booking
      )}`;
    }

    return organizationName;
  }

  function getLodgingCalendarEventColor(booking) {
    /*
      When staff are looking at one specific building,
      every bar uses that building's color.
    */
    if (
      selectedBuilding !== "all" &&
      selectedBuilding !== "unassigned"
    ) {
      const selectedBuildingConfig =
        getBuildingConfig(selectedBuilding);

      return (
        selectedBuildingConfig?.eventClass ||
        "calendar-lodging-unassigned"
      );
    }

    /*
      Explicit Unassigned view gets the neutral gray color.
    */
    if (selectedBuilding === "unassigned") {
      return "calendar-lodging-unassigned";
    }

    /*
      In All groups mode, use the first assigned building
      as the booking's primary display color.

      The event text still lists all assigned buildings.
    */
    const assignedBuildingIds =
      getAssignedBuildingIds(booking);

    if (!assignedBuildingIds.length) {
      return "calendar-lodging-unassigned";
    }

    const primaryBuilding =
      getBuildingConfig(assignedBuildingIds[0]);

    return (
      primaryBuilding?.eventClass ||
      "calendar-lodging-unassigned"
    );
  }

  function handleAvailabilityDateChange(setter, value) {
    setter(value);
    setAvailabilityError("");
    setAvailabilitySummary(null);
  }


  function generateAvailableLodgingSummary() {
    const startDate =
      parseDateOnly(availabilityStartDate);

    const endDate =
      parseDateOnly(availabilityEndDate);

    if (!startDate || !endDate) {
      setAvailabilitySummary(null);
      setAvailabilityError(
        "Choose both a start date and an end date."
      );
      return;
    }

    if (endDate < startDate) {
      setAvailabilitySummary(null);
      setAvailabilityError(
        "The end date must be the same as or later than the start date."
      );
      return;
    }

    /*
      Hosting is not drawn on this calendar, but rooms it holds are not
      free: the availability check counts it (hiddenOccupancy). The show
      toggles change only what is drawn, never what holds a room.
    */
    const buildings = describeLodgingAvailability(
      [...(datedInquiries || []), ...hiddenOccupancy].filter(countsForLodgingOccupancy),
      availabilityStartDate,
      availabilityEndDate
    ).map((building) => ({
      ...building,
      overlappingBookings: building.stays.map((stay) => stay.booking),
      isAvailable: building.status === "available",
    }));

    setAvailabilityError("");
    setAvailabilitySummary({
      startDate: availabilityStartDate,
      endDate: availabilityEndDate,
      buildings,
    });
  }


  const availableBuildingCount =
    availabilitySummary
      ? availabilitySummary.buildings.filter(
          (building) => building.isAvailable
        ).length
      : 0;

  const assignedBuildingCount =
    availabilitySummary
      ? availabilitySummary.buildings.length -
        availableBuildingCount
      : 0;

  const conflictBuildingCount =
    availabilitySummary
      ? availabilitySummary.buildings.filter(
          (building) => building.status === "conflict"
        ).length
      : 0;


  function goToPreviousWeek(){

    setSelectedWeekStart(
      addDays(
        selectedWeekStart,
        -7
      )
    );

  }


  function goToNextWeek(){

    setSelectedWeekStart(
      addDays(
        selectedWeekStart,
        7
      )
    );

  }


  return (
    <section className="calendar-view-page lodging-calendar-page" data-tutorial-target="calendar-view">
      <article className="dashboard-card calendar-view-card lodging-calendar-card">

        <div className="calendar-view-header">
          <div>
            <p className="dashboard-eyebrow">
              {eyebrow}
            </p>

            <h2 data-tutorial-target="calendar-title">
              {monthNames[selectedMonth]}{" "}
              {selectedYear}
            </h2>

            <p>
              See when each group is here and
              which buildings they use.
            </p>
          </div>

          <button
            className="secondary-dashboard-button"
            type="button"
            onClick={goToCurrentMonth}
            data-tutorial-target="calendar-today"
          >
            This Month
          </button>
        </div>

        <fieldset className="calendar-exception-toggles" data-tutorial-target="calendar-exceptions">
          {CALENDAR_SHOW_TOGGLES.filter(
            (toggle) => toggle.key !== "inquiry" || hasInquiries
          ).map((toggle) => (
            <label key={toggle.key}>
              <input
                type="checkbox"
                checked={Boolean(shownExceptions[toggle.key])}
                onChange={() => toggleShown(toggle.key)}
              />
              {toggle.label}
              {showToggleCounts[toggle.key] > 0 && (
                <span className="calendar-exception-count">
                  {showToggleCounts[toggle.key]} this month
                </span>
              )}
            </label>
          ))}
        </fieldset>

        <div
          className="calendar-view-switcher"
          aria-label="Calendar views"
          data-tutorial-target="calendar-views"
        >
          {calendarViewOptions.map((option) => (
            <button
              className={
                calendarView === option.value
                  ? "active"
                  : ""
              }
              type="button"
              key={option.value}
              data-tutorial-target={option.tutorialTarget}
              onClick={() =>
                setCalendarView(option.value)
              }
            >
              {option.label}
            </button>
          ))}
        </div>


        <section className="lodging-availability-generator" data-tutorial-target="lodging-availability">
          <div className="lodging-availability-generator-header">
            <div>
              <span className="lodging-availability-kicker">
                Availability lookup
              </span>

              <h3>
                Generate available lodging summary
              </h3>

              <p>
                Choose the arrival and departure dates. Lodging
                is counted by night, so a group leaving on the
                arrival date does not overlap.
              </p>
            </div>

            <span className="lodging-availability-note">
              Night-based summary
            </span>
          </div>

          <div className="lodging-availability-controls">
            <label>
              <span>Start date</span>

              <input
                type="date"
                value={availabilityStartDate}
                onChange={(event) =>
                  handleAvailabilityDateChange(
                    setAvailabilityStartDate,
                    event.target.value
                  )
                }
              />
            </label>

            <label>
              <span>End date</span>

              <input
                type="date"
                value={availabilityEndDate}
                min={availabilityStartDate || undefined}
                onChange={(event) =>
                  handleAvailabilityDateChange(
                    setAvailabilityEndDate,
                    event.target.value
                  )
                }
              />
            </label>

            <button
              className="lodging-availability-generate-button"
              type="button"
              onClick={generateAvailableLodgingSummary}
            >
              Generate Available Lodging Summary
            </button>
          </div>

          {availabilityError && (
            <p
              className="lodging-availability-error"
              role="alert"
            >
              {availabilityError}
            </p>
          )}

          {availabilitySummary && (
            <div className="lodging-availability-summary">
              <div className="lodging-availability-summary-header">
                <div>
                  <span>Availability summary</span>

                  <strong>
                    {formatDateRange(
                      availabilitySummary.startDate,
                      availabilitySummary.endDate
                    )}
                  </strong>
                </div>

                <div className="lodging-availability-summary-totals">
                  <span className="available">
                    {availableBuildingCount} clear
                  </span>

                  <span className="assigned">
                    {assignedBuildingCount} in use
                  </span>

                  {conflictBuildingCount > 0 && (
                    <span className="conflict">
                      {conflictBuildingCount} room conflict
                      {conflictBuildingCount === 1 ? "" : "s"}
                    </span>
                  )}
                </div>
              </div>

              <div className="lodging-availability-summary-grid">
                {availabilitySummary.buildings.map(
                  (building) => (
                    <article
                      className={[
                        "lodging-availability-building-card",
                        building.colorClass || "",
                        building.isAvailable
                          ? "is-available"
                          : "has-assignments",
                        building.status === "conflict"
                          ? "has-conflict"
                          : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      key={building.id}
                    >
                      <div className="lodging-availability-building-heading">
                        <div className="lodging-availability-building-name">
                          <span className="lodging-availability-building-image">
                            {building.image && (
                            <img
                              src={building.image}
                              alt=""
                              aria-hidden="true"
                              onError={(event) => {
                                event.currentTarget.style.display =
                                  "none";
                              }}
                            />
                            )}
                          </span>

                          <div>
                            <strong>
                              {building.label}
                            </strong>

                            <small>
                              {building.isAvailable
                                ? "No group stays here on these nights"
                                : `${building.overlappingBookings.length} group${
                                    building.overlappingBookings.length === 1
                                      ? ""
                                      : "s"
                                  } staying`}
                            </small>
                          </div>
                        </div>

                        <span
                          className={`lodging-availability-status ${
                            building.isAvailable
                              ? "available"
                              : building.status === "conflict"
                                ? "conflict"
                                : "assigned"
                          }`}
                        >
                          {
                            {
                              available: "Available",
                              "in-use": "In use",
                              shared: "Shared",
                              conflict: "Room conflict",
                            }[building.status]
                          }
                        </span>
                      </div>

                      {building.isAvailable ? (
                        <p className="lodging-availability-clear-message">
                          No dated booking in the selected
                          period is currently assigned to this
                          building.
                        </p>
                      ) : (
                        <div className="lodging-availability-conflicts">
                          {building.conflicts.map((conflict) => (
                            <p
                              className="lodging-availability-room-conflict"
                              key={`${conflict.buildingLabel}-${conflict.roomLabel}-${conflict.bookings
                                .map((booking) => booking.id)
                                .join("-")}`}
                            >
                              {conflict.buildingLabel} {conflict.roomLabel}:{" "}
                              {conflict.bookings
                                .map(
                                  (booking) =>
                                    booking.organizationName ||
                                    "Unnamed Organization"
                                )
                                .join(" and ")}{" "}
                              share this room on {conflict.nights.length} night
                              {conflict.nights.length === 1 ? "" : "s"}.
                            </p>
                          ))}

                          {building.notes.map((note) => (
                            <p
                              className="lodging-availability-room-note"
                              key={note}
                            >
                              {note}
                            </p>
                          ))}

                          <span>Groups staying these nights</span>

                          <ul role="presentation">
                            {building.overlappingBookings
                              .slice(0, 3)
                              .map((booking, index) => (
                                <li
                                  key={`${building.id}-${
                                    booking.id || index
                                  }`}
                                  {...getBookingOpenProps(booking, onOpenBooking)}
                                >
                                  <div>
                                    <strong>
                                      {booking.organizationName ||
                                        "Unnamed Organization"}
                                    </strong>

                                    <small>
                                      {formatDateRange(
                                        booking.startDate,
                                        booking.endDate
                                      )}
                                    </small>
                                  </div>

                                  <span>
                                    {getBookingDisplayState(booking).label}
                                  </span>
                                </li>
                              ))}
                          </ul>

                          {building.overlappingBookings.length >
                            3 && (
                            <em>
                              +{
                                building.overlappingBookings
                                  .length - 3
                              } more assignment
                              {building.overlappingBookings
                                .length - 3 ===
                              1
                                ? ""
                                : "s"}
                            </em>
                          )}
                        </div>
                      )}
                    </article>
                  )
                )}
              </div>

              <p className="lodging-availability-summary-footnote">
                Counted: every booking and hosting entry except
                open inquiries and clearly cancelled groups.
                Hosting is not drawn on this calendar but still
                holds its rooms.
                Several groups can share a building; a room
                conflict is shown only when the saved Housing
                assignments put two groups in the same room on
                the same night. Where room detail is missing,
                the card says so instead.
              </p>
            </div>
          )}
        </section>

        <div
          className="lodging-calendar-building-switcher"
          aria-label="Lodging building filters"
          data-tutorial-target="lodging-buildings"
        >
          {buildingOptions.map((building) => {
            const isActive =
              selectedBuilding === building.id;

            return (
              <button
                className={[
                  "lodging-calendar-building-option",
                  building.colorClass || "",
                  isActive ? "active" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                type="button"
                key={building.id}
                data-tutorial-target={{ all: "lodging-building-all", bethel: "lodging-building-bethel" }[building.id]}
                onClick={() =>
                  setSelectedBuilding(building.id)
                }
              >
                {building.image ? (
                  <span className="lodging-calendar-building-image">
                    <img
                      src={building.image}
                      alt=""
                      aria-hidden="true"
                      onError={(event) => {
                        event.currentTarget.style.display =
                          "none";
                      }}
                    />
                  </span>
                ) : (
                  <span className="lodging-calendar-building-marker">
                    <i />
                    <i />
                    <i />
                  </span>
                )}

                <span className="lodging-calendar-building-copy">
                  <span>{building.label}</span>

                  <strong>{building.count}</strong>
                </span>
              </button>
            );
          })}
        </div>


        <div className="calendar-controls calendar-controls-large">
          <button
            type="button"
            onClick={goToPreviousMonth}
            aria-label="Previous month"
          >
            «
          </button>

          <select
            value={selectedMonth}
            onChange={(event) =>
              setSelectedMonth(
                Number(event.target.value)
              )
            }
          >
            {monthNames.map((month, index) => (
              <option
                value={index}
                key={month}
              >
                {month}
              </option>
            ))}
          </select>

          <select
            value={selectedYear}
            onChange={(event) =>
              setSelectedYear(
                Number(event.target.value)
              )
            }
          >
            {yearOptions.map((year) => (
              <option
                value={year}
                key={year}
              >
                {year}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={goToNextMonth}
            aria-label="Next month"
            data-tutorial-target="calendar-next"
          >
            »
          </button>
        </div>


        {calendarView === "month" && (
          <BookingCalendar
            tutorialTarget="calendar-grid"
            calendarCells={calendarCells}
            datedInquiries={filteredDatedInquiries}
            selectedYear={selectedYear}
            selectedMonth={selectedMonth}
            getCalendarEventColor={getCalendarEventColor}
            getEventColor={getLodgingCalendarEventColor}
            getEventLabel={getLodgingCalendarEventLabel}
            getRoomText={getBookingLodgingDisplayText}
            onOpenBooking={openBarMenu}
            isLarge
          />
        )}

        {calendarView === "week" && (
          <div className="calendar-week-view">
            <div className="calendar-week-controls" data-tutorial-target="calendar-week-controls">
              <button type="button" onClick={goToPreviousWeek}>
                ‹ Previous Week
              </button>

              <strong>{formatWeekRange(selectedWeekStart)}</strong>

              <button type="button" onClick={goToNextWeek}>
                Next Week ›
              </button>
            </div>

            <div className="calendar-week-grid">
              {selectedWeekDays.map((day) => (
                <div
                  className={`calendar-week-day ${
                    day.isToday ? "calendar-week-day-today" : ""
                  }`}
                  key={day.date.toISOString()}
                  aria-current={day.isToday ? "date" : undefined}
                >
                  <div className="calendar-week-day-header">
                    <span>{day.dayLabel}</span>
                    <strong>{day.date.getDate()}</strong>
                  </div>

                  {day.inquiries.length > 0 ? (
                    <div className="calendar-week-events">
                      {day.inquiries.map((inquiry) => (
                        <div
                          className={`calendar-week-event ${getCalendarEventColor(
                            inquiry.status
                          )}`}
                          key={`${inquiry.id}-${day.date.toISOString()}`}
                          {...getBookingOpenProps(inquiry, openBarMenu)}
                        >
                          <strong>{inquiry.organizationName}</strong>

                          <span>{inquiry.status}</span>

                          <small>
                            {inquiry.retreatType || "No retreat type"}
                          </small>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="calendar-week-empty">No bookings</p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}



        {calendarView === "year" && (
          <div className="calendar-year-view" data-tutorial-target="calendar-year-view">
            <div className="calendar-year-toolbar">
              <div className="calendar-controls calendar-controls-large calendar-year-controls">
                <button
                  type="button"
                  onClick={() => setSelectedYear(selectedYear - 1)}
                >
                  «
                </button>

                <select
                  value={selectedYear}
                  onChange={(event) => setSelectedYear(Number(event.target.value))}
                >
                  {yearOptions.map((year) => (
                    <option value={year} key={year}>
                      {year}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => setSelectedYear(selectedYear + 1)}
                >
                  »
                </button>
              </div>

              <div
                className="calendar-year-view-toggle"
                aria-label="Year display views"
              >
                {yearDisplayViewOptions.map((option) => (
                  <button
                    className={yearDisplayView === option.value ? "active" : ""}
                    type="button"
                    key={option.value}
                    onClick={() => setYearDisplayView(option.value)}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>

            {yearDisplayView === "heatmap" && (
              <>
                <div className="calendar-year-heatmap-legend">
                  <span>
                    <i className="calendar-year-heatmap-dot calendar-year-heatmap-dot-confirmed"></i>
                    Building colors
                  </span>

                  <em>Darker days have more dated bookings.</em>
                </div>

                <div className="calendar-year-heatmap">
                  {selectedYearHeatmapMonths.map((month) => (
                    <section
                      className="calendar-year-heatmap-month"
                      key={month.monthName}
                    >
                      <div className="calendar-year-heatmap-month-header">
                        <strong>{month.monthName}</strong>
                      </div>

                      <div className="calendar-year-heatmap-weekdays">
                        {weekDayLabels.map((dayLabel) => (
                          <span key={dayLabel}>{dayLabel.slice(0, 1)}</span>
                        ))}
                      </div>

                      <div className="calendar-year-heatmap-days">
                        {Array.from({ length: month.leadingBlankDays }).map(
                          (_, blankIndex) => (
                            <span
                              className="calendar-year-heatmap-day-empty"
                              key={`blank-${month.monthName}-${blankIndex}`}
                            ></span>
                          )
                        )}

                        {month.days.map((day) => {
                          const dayClasses = [
                            "calendar-year-heatmap-day",
                            day.totalCount > 0
                              ? "calendar-year-heatmap-day-active"
                              : "",
                            day.primaryBucket
                              ? getBuildingConfig(day.primaryBucket)?.colorClass
                              : "",
                            toDateKey(day.date) === propertyToday
                              ? "calendar-year-heatmap-day-today"
                              : "",
                          ]
                          .filter(Boolean)
                          .join(" ");

                          return (
                            <button
                              className={dayClasses}
                              type="button"
                              key={day.date.toISOString()}
                              title={getHeatmapDayTitle(day)}
                              aria-label={getHeatmapDayTitle(day)}
                              aria-current={
                                toDateKey(day.date) === propertyToday ? "date" : undefined
                              }
                              style={{
                                "--heat-opacity": day.heatOpacity,
                              }}
                              onClick={() => openMonthFromYearView(month.monthIndex)}
                            >
                              <span>{day.dayNumber}</span>

                              {day.totalCount > 1 && (
                                <strong>{day.totalCount}</strong>
                              )}

                              {selectedBuilding === "all" &&
                                day.activeBuckets.length > 1 && (
                                  <div className="calendar-year-heatmap-day-dots">
                                    {day.activeBuckets.map((bucket) => (
                                      <i
                                        className={`calendar-year-heatmap-dot calendar-year-heatmap-dot-${bucket}`}
                                        key={bucket}
                                      ></i>
                                    ))}
                                  </div>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </section>
                  ))}
                </div>
              </>
            )}

            {yearDisplayView === "cards" && (
              <div className="calendar-year-grid">
                {selectedYearMonths.map((month) => (
                  <button
                    className="calendar-year-card"
                    type="button"
                    key={month.monthName}
                    onClick={() => openMonthFromYearView(month.monthIndex)}
                  >
                    <div>
                      <span>{month.monthName}</span>

                      <strong>{month.inquiries.length}</strong>
                    </div>

                    <small>
                      dated booking
                      {month.inquiries.length === 1 ? "" : "s"}
                    </small>

                    {month.inquiries.length > 0 ? (
                      <div className="calendar-year-preview-list">
                        {month.inquiries.slice(0, 3).map((inquiry) => (
                          <p key={inquiry.id}>
                            <i
                              className={`legend-dot ${getCalendarEventColor(
                                inquiry.status
                              )}`}
                            ></i>
                            {inquiry.organizationName}
                          </p>
                        ))}

                        {month.inquiries.length > 3 && (
                          <em>+{month.inquiries.length - 3} more</em>
                        )}
                      </div>
                    ) : (
                      <p className="calendar-year-empty">No dated bookings</p>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

      </article>


      <aside className="dashboard-card calendar-view-agenda lodging-calendar-agenda" data-tutorial-target="calendar-agenda">
        <div className="dashboard-card-header">
          <div>
            <h2 data-tutorial-target="lodging-agenda-title">
              {selectedBuildingLabel}
            </h2>

            <p>
              {visibleMonthBookings.length}{" "}
              booking
              {visibleMonthBookings.length === 1
                ? ""
                : "s"}{" "}
              shown for{" "}
              {monthNames[selectedMonth]}.
            </p>
          </div>
        </div>


        {visibleMonthBookings.length > 0 ? (
          <div className="calendar-agenda-list">
            {visibleMonthBookings.map(
              (booking) => (
                <div
                  className={`calendar-agenda-card lodging-calendar-agenda-card ${
                    getCalendarVisibilityKey(booking) === "cancelled" ? "is-cancelled-event" : ""
                  }`}
                  key={booking.id}
                  data-tutorial-target="calendar-agenda-booking"
                  {...getBookingOpenProps(booking, onOpenBooking)}
                >
                  <div>
                    <strong>
                      {booking.organizationName}
                    </strong>

                    <span
                      className={`calendar-agenda-status lodging-calendar-status calendar-display-state is-${
                        getBookingDisplayState(booking).key
                      }`}
                    >
                      {getBookingDisplayState(booking).label}
                    </span>

                  </div>

                  <p>
                    {formatDateRange(
                      booking.startDate,
                      booking.endDate
                    )}
                  </p>

                  <small>
                    {getBookingLodgingDisplayText(
                      booking
                    )}
                  </small>

                  {onSaveBooking && (
                    // Keeps clicks and keys in the dropdown from opening the booking.
                    <div onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
                      <BookingHostSelect booking={booking} onSaveBooking={onSaveBooking} staffUsers={staffUsers} />
                    </div>
                  )}
                </div>
              )
            )}
          </div>
        ) : (
          <div className="empty-state">
            <strong>
              No groups shown
            </strong>

            <p>
              {selectedBuilding === "all"
                ? "There are no groups shown this month."
                : `There are no groups using ${selectedBuildingLabel} this month.`}
            </p>
          </div>
        )}
      </aside>

      {menuBooking && (
        <CalendarBookingMenu
          booking={menuBooking}
          staffUsers={staffUsers}
          onSaveBooking={onSaveBooking}
          onOpenBooking={(id) => {
            setMenuBookingId("");
            onOpenBooking(id);
          }}
          onClose={() => setMenuBookingId("")}
        />
      )}
    </section>
  );
}

function CalendarBookingMenu({ booking, staffUsers, onSaveBooking, onOpenBooking, onClose }) {
  useEffect(() => {
    const closeOnEscape = (event) => event.key === "Escape" && onClose();
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  return (
    <div className="calendar-booking-menu-backdrop" role="presentation" onClick={onClose}>
      <div
        className="calendar-booking-menu"
        role="dialog"
        aria-modal="true"
        aria-label={`${booking.organizationName}: assign host or open booking`}
        onClick={(event) => event.stopPropagation()}
      >
        <header>
          <div>
            <strong>{booking.organizationName}</strong>
            <span>{formatDateRange(booking.startDate, booking.endDate)}</span>
          </div>
          <button type="button" className="calendar-booking-menu-close" aria-label="Close" onClick={onClose}>
            <FaTimes aria-hidden="true" />
          </button>
        </header>

        <BookingHostSelect booking={booking} onSaveBooking={onSaveBooking} staffUsers={staffUsers} />

        <button
          type="button"
          className="primary-dashboard-button"
          autoFocus
          onClick={() => onOpenBooking(booking.id)}
        >
          <FaExternalLinkAlt aria-hidden="true" />
          Open booking
        </button>
      </div>
    </div>
  );
}
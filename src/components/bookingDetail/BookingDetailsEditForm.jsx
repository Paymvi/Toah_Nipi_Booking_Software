import { useState } from "react";
import {
  FaCalendarAlt,
  FaBed,
  FaBuilding,
  FaCheckCircle,
  FaDollarSign,
  FaInfoCircle,
  FaUserPlus,
} from "react-icons/fa";
import { isHousingAuthoritative } from "../../utils/masterImportMerge";
import {
  applyBookingClassification,
  getBookingClassificationOptions,
  getBookingClassificationValue,
} from "../../utils/bookingClassification";
import { mirrorTopLevelIntoDetails, recordStaffEdits } from "../../utils/bookingFields";
import { getSecondaryContact, formatSecondaryContactPhone } from "../../utils/secondaryContact";

function createBookingEditFormState(booking) {
  const secondaryContact = getSecondaryContact(booking);

  return {
    ...secondaryContact,
    secondaryContactPhone: formatSecondaryContactPhone(
      secondaryContact.secondaryContactPhone
    ),
    organizationName: booking.organizationName || "",
    contactName: booking.contactName === "No contact name" ? "" : booking.contactName || "",
    email: booking.email === "No email provided" ? "" : booking.email || "",
    phone: booking.phone === "No phone provided" ? "" : booking.phone || "",

    startDate: booking.startDate || "",
    endDate: booking.endDate || "",
    desiredDatesText: booking.desiredDatesText || "",

    attendeeCount: booking.attendeeCount || "",
    retreatType: booking.retreatType || "",
    classification: getBookingClassificationValue(booking),

    roomName: booking.roomName === "Unassigned" ? "" : booking.roomName || "",
    buildingsRooms: booking.buildingsRooms || "",

    meals: booking.meals || "",
    foodAllergies: booking.foodAllergies || "",
    needToKnow: booking.needToKnow || "",
    linenSets: booking.linenSets || "",
    activities: booking.activities || "",

    persons: booking.persons || "",
    nights: booking.nights || "",
    mealCount: booking.mealCount || "",
    camperDays: booking.camperDays || "",

    usageFee: booking.usageFee || "",
    lodgingCost: booking.lodgingCost || "",
    foodCost: booking.foodCost || "",
    miscCost: booking.miscCost || "",

    notes: booking.notes || "",
  };
}

function BookingEditField({
  label,
  value,
  onChange,
  type = "text",
  multiline = false,
  full = false,
  options,
  name,
  inputMode,
  autoComplete,
  pattern,
  title,
  readOnlyReason = "",
}) {
  const disabled = Boolean(readOnlyReason);

  return (
    <label className={`rental-field${full ? " rental-field-full" : ""}`}>
      <span>
        {label}
        {readOnlyReason && <small>{readOnlyReason}</small>}
      </span>

      {options ? (
        <select
          value={value || ""}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
        >
          {options.map((option) => {
            const optionValue = typeof option === "object" ? option.value : option;
            const optionLabel = typeof option === "object" ? option.label : option;

            return (
              <option value={optionValue} key={optionValue}>
                {optionLabel}
              </option>
            );
          })}
        </select>
      ) : multiline ? (
        <textarea
          value={value || ""}
          rows="3"
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <input
          type={type}
          name={name}
          inputMode={inputMode}
          autoComplete={autoComplete}
          pattern={pattern}
          title={title}
          value={value || ""}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </label>
  );
}

// Top-level fields this form edits; changes are recorded for re-imports.
const BOOKING_EDIT_TRACKED_FIELDS = [
  "organizationName", "contactName", "email", "phone",
  "startDate", "endDate", "desiredDatesText",
  "attendeeCount", "retreatType", "status", "waitlist",
  "roomName", "buildingsRooms",
  "meals", "foodAllergies", "needToKnow", "linenSets", "activities",
  "persons", "nights", "mealCount", "camperDays",
  "usageFee", "lodgingCost", "foodCost", "miscCost",
  "notes",
];

export default function BookingDetailsEditForm({ booking, onSaveBooking }) {
  const [isSaving, setIsSaving] = useState(false);
  const [wasSaved, setWasSaved] = useState(false);
  const housingIsAuthoritative = isHousingAuthoritative(booking);
  const housingReadOnlyReason = housingIsAuthoritative
    ? "Managed on the Housing tab."
    : "";
  const [formData, setFormData] = useState(() =>
    createBookingEditFormState(booking)
  );
  const [savedFormJson, setSavedFormJson] = useState(() =>
    JSON.stringify(createBookingEditFormState(booking))
  );

  // Another booking opened: start from its saved values.
  const [formBookingId, setFormBookingId] = useState(booking.id);
  if (formBookingId !== booking.id) {
    const nextFormData = createBookingEditFormState(booking);
    setFormBookingId(booking.id);
    setFormData(nextFormData);
    setSavedFormJson(JSON.stringify(nextFormData));
    setWasSaved(false);
  }

  const updateField = (fieldName, value) => {
    setWasSaved(false);
    setFormData((currentData) => ({
      ...currentData,
      [fieldName]: value,
    }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (isSaving) {
      return;
    }

    const desiredDatesText =
      formData.desiredDatesText.trim() ||
      [formData.startDate, formData.endDate].filter(Boolean).join(" - ");

    const updatedBooking = {
      ...booking,

      organizationName:
        formData.organizationName.trim() || "Unnamed Organization",

      contactName: formData.contactName.trim(),
      name: formData.contactName.trim(),

      email: formData.email.trim(),
      phone: formData.phone.trim(),

      rentalFormDetails: {
        ...(booking.rentalFormDetails || {}),
        secondaryContactName: formData.secondaryContactName.trim(),
        secondaryContactPhone: formData.secondaryContactPhone.trim(),
        secondaryContactEmail: formData.secondaryContactEmail.trim(),
      },

      startDate: formData.startDate,
      endDate: formData.endDate,
      desiredDatesText,

      attendeeCount: formData.attendeeCount.trim(),
      groupSize: formData.attendeeCount.trim(),

      retreatType: formData.retreatType.trim(),

      // The Housing tab owns lodging once it has been saved (AUDIT-007).
      roomName: housingIsAuthoritative
        ? booking.roomName
        : formData.roomName.trim() || "Unassigned",
      buildingsRooms: housingIsAuthoritative
        ? booking.buildingsRooms
        : formData.buildingsRooms.trim(),

      meals: formData.meals.trim(),
      foodAllergies: formData.foodAllergies.trim(),
      needToKnow: formData.needToKnow.trim(),
      linenSets: formData.linenSets.trim(),
      activities: formData.activities.trim(),

      persons: formData.persons.trim(),
      nights: formData.nights.trim(),
      mealCount: formData.mealCount.trim(),
      camperDays: formData.camperDays.trim(),

      usageFee: formData.usageFee.trim(),
      lodgingCost: formData.lodgingCost.trim(),
      foodCost: formData.foodCost.trim(),
      miscCost: formData.miscCost.trim(),

      notes: formData.notes.trim(),
    };

    /*
      Classification replaces the old status dropdowns; status and waitlist
      change only when staff pick a different classification. Then the
      edited fields are recorded (re-imports keep them) and copied into the
      duplicated detail copies Master records carry (AUDIT-003).
    */
    const classifiedBooking = applyBookingClassification(
      updatedBooking,
      formData.classification
    );
    const trackedBooking = recordStaffEdits(
      booking,
      classifiedBooking,
      BOOKING_EDIT_TRACKED_FIELDS
    );
    const bookingToSave = mirrorTopLevelIntoDetails(trackedBooking);

    setIsSaving(true);

    try {
      await onSaveBooking(bookingToSave);
      setSavedFormJson(JSON.stringify(formData));
      setWasSaved(true);
    } catch {
      // The save handler already explained the failure; keep the edits on screen.
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <main className="rental-page rental-page-embedded">
      <section className="rental-card">
        <header className="rental-header">
          <h1>Edit Booking Details</h1>
        </header>

        {wasSaved && (
          <div className="success-message">
            <FaCheckCircle />

            <div>
              <strong>Booking updated.</strong>
              <span>Your changes have been saved.</span>
            </div>
          </div>
        )}

        <form
          className="rental-form"
          onSubmit={handleSubmit}
          data-tutorial-unsaved={
            JSON.stringify(formData) !== savedFormJson
              ? "changes on the Edit tab"
              : undefined
          }
        >
        <section className="rental-form-section">
          <header className="rental-section-header">
            <div className="rental-section-icon">
              <FaBuilding />
            </div>

            <div>
              <h2>Group Information</h2>
              <p>Organization, contact, and basic rental identity.</p>
            </div>
          </header>

          <div className="rental-section-body">

          <div className="rental-field-grid">
            <BookingEditField
              label="Rental / Group Name"
              value={formData.organizationName}
              onChange={(value) => updateField("organizationName", value)}
            />

            <BookingEditField
              label="Primary Contact"
              value={formData.contactName}
              onChange={(value) => updateField("contactName", value)}
            />

            <BookingEditField
              label="Email"
              type="email"
              value={formData.email}
              onChange={(value) => updateField("email", value)}
            />

            <BookingEditField
              label="Phone"
              value={formData.phone}
              onChange={(value) => updateField("phone", value)}
            />
          </div>
          </div>
        </section>

        <section className="rental-form-section">
          <header className="rental-section-header">
            <div className="rental-section-icon">
              <FaUserPlus />
            </div>

            <div>
              <h2>Secondary Contact (Optional)</h2>
              <p>All three fields can be left blank.</p>
            </div>
          </header>

          <div className="rental-section-body">

          <div className="rental-field-grid">
            <BookingEditField
              label="Secondary Contact Name"
              name="secondaryContactName"
              autoComplete="section-secondary name"
              value={formData.secondaryContactName}
              onChange={(value) => updateField("secondaryContactName", value)}
            />

            <BookingEditField
              label="Secondary Contact Phone"
              name="secondaryContactPhone"
              type="tel"
              inputMode="numeric"
              autoComplete="section-secondary tel"
              pattern="[0-9]{3}-[0-9]{3}-[0-9]{4}"
              title="Enter a 10-digit phone number"
              value={formData.secondaryContactPhone}
              onChange={(value) => updateField(
                "secondaryContactPhone",
                formatSecondaryContactPhone(value)
              )}
            />

            <BookingEditField
              label="Secondary Contact Email"
              name="secondaryContactEmail"
              type="email"
              autoComplete="section-secondary email"
              value={formData.secondaryContactEmail}
              onChange={(value) => updateField("secondaryContactEmail", value)}
            />
          </div>
          </div>
        </section>

        <section className="rental-form-section">
          <header className="rental-section-header">
            <div className="rental-section-icon">
              <FaCalendarAlt />
            </div>

            <div>
              <h2>Rental Details</h2>
              <p>Dates, guest count, and whether the booking is cancelled or waitlisted. Contract, deposit and other progress is tracked in the guest portal.</p>
            </div>
          </header>

          <div className="rental-section-body">

          <div className="rental-field-grid">
            <BookingEditField
              label="Start Date"
              type="date"
              value={formData.startDate}
              onChange={(value) => updateField("startDate", value)}
            />

            <BookingEditField
              label="End Date"
              type="date"
              value={formData.endDate}
              onChange={(value) => updateField("endDate", value)}
            />

            <BookingEditField
              label="Guest Count"
              value={formData.attendeeCount}
              onChange={(value) => updateField("attendeeCount", value)}
            />

            <BookingEditField
              label="Retreat Type"
              value={formData.retreatType}
              onChange={(value) => updateField("retreatType", value)}
            />

            <BookingEditField
              label="Booking"
              value={formData.classification}
              options={getBookingClassificationOptions(booking)}
              readOnlyReason={
                formData.classification === "archive"
                  ? "Archive records cannot be reclassified."
                  : ""
              }
              onChange={(value) => updateField("classification", value)}
            />
          </div>
          </div>
        </section>

        <section className="rental-form-section">
          <header className="rental-section-header">
            <div className="rental-section-icon">
              <FaBed />
            </div>

            <div>
              <h2>Housing & Program</h2>
              <p>Rooms, meals, linen sets, activities, and staff notes.</p>
            </div>
          </header>

          <div className="rental-section-body">

          <div className="rental-field-grid">
            <BookingEditField
              label="Assigned Room / Area"
              value={formData.roomName}
              readOnlyReason={housingReadOnlyReason}
              onChange={(value) => updateField("roomName", value)}
            />

            <BookingEditField
              label="Buildings / Rooms"
              value={formData.buildingsRooms}
              readOnlyReason={housingReadOnlyReason}
              onChange={(value) => updateField("buildingsRooms", value)}
            />

            <BookingEditField
              label="Meals"
              value={formData.meals}
              onChange={(value) => updateField("meals", value)}
            />

            <BookingEditField
              label="# Meals"
              value={formData.mealCount}
              onChange={(value) => updateField("mealCount", value)}
            />

            <BookingEditField
              label="Linen Sets"
              value={formData.linenSets}
              onChange={(value) => updateField("linenSets", value)}
            />

            <BookingEditField
              label="Activities"
              value={formData.activities}
              onChange={(value) => updateField("activities", value)}
            />

            <BookingEditField
              label="Food Allergies"
              value={formData.foodAllergies}
              multiline
              onChange={(value) => updateField("foodAllergies", value)}
            />

            <BookingEditField
              label="Need To Know"
              value={formData.needToKnow}
              multiline
              onChange={(value) => updateField("needToKnow", value)}
            />
          </div>
          </div>
        </section>

        <section className="rental-form-section">
          <header className="rental-section-header">
            <div className="rental-section-icon">
              <FaDollarSign />
            </div>

            <div>
              <h2>Counts & Billing</h2>
              <p>Optional spreadsheet-style values for reporting.</p>
            </div>
          </header>

          <div className="rental-section-body">

          <div className="rental-field-grid">
            <BookingEditField
              label="# Persons"
              value={formData.persons}
              onChange={(value) => updateField("persons", value)}
            />

            <BookingEditField
              label="# Nights"
              value={formData.nights}
              onChange={(value) => updateField("nights", value)}
            />

            <BookingEditField
              label="Camper Days"
              value={formData.camperDays}
              onChange={(value) => updateField("camperDays", value)}
            />

            <BookingEditField
              label="Usage Fee"
              value={formData.usageFee}
              onChange={(value) => updateField("usageFee", value)}
            />

            <BookingEditField
              label="$ Lodging"
              value={formData.lodgingCost}
              onChange={(value) => updateField("lodgingCost", value)}
            />

            <BookingEditField
              label="$ Food"
              value={formData.foodCost}
              onChange={(value) => updateField("foodCost", value)}
            />

            <BookingEditField
              label="$ Misc."
              value={formData.miscCost}
              onChange={(value) => updateField("miscCost", value)}
            />
          </div>
          </div>
        </section>

        <section className="rental-form-section">
          <header className="rental-section-header">
            <div className="rental-section-icon">
              <FaInfoCircle />
            </div>

            <div>
              <h2>Additional Notes</h2>
              <p>Internal notes for staff follow-up.</p>
            </div>
          </header>

          <div className="rental-section-body">

          <BookingEditField
            full
            label="Notes"
            value={formData.notes}
            multiline
            onChange={(value) => updateField("notes", value)}
          />
          </div>
        </section>

        <div
          className="form-actions"
          data-tutorial-target="booking-edit-actions"
        >
          <button type="submit" disabled={isSaving} data-tutorial-guard>
            {isSaving ? "Saving..." : "Save Changes"}
          </button>
        </div>
        </form>
      </section>
    </main>
  );
}

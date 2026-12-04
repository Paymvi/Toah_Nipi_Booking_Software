import { useState } from "react";
import {
  FaBed,
  FaCalendarAlt,
  FaCheckCircle,
  FaChild,
  FaDollarSign,
  FaFileContract,
  FaGlobeAmericas,
  FaMoon,
  FaTable,
  FaUser,
  FaUserMinus,
  FaUserPlus,
  FaUsers,
  FaUtensils,
} from "react-icons/fa";
import TimeField from "../TimeField";
import MealScheduleGrid from "../MealScheduleGrid";
import AllergyListField from "../AllergyListField";
import ActivityListField from "../ActivityListField";
import FacilityListField from "../FacilityListField";
import LodgingLinensFields from "../LodgingLinensFields";
import {
  breakfastTimeOptions,
  dinnerTimeOptions,
  ethnicBreakdownOptions,
  formatTimeOptionLabel,
  lunchTimeOptions,
  paymentMethods,
  retreatTypes,
} from "../../constants/bookingFormOptions";
import { getBookingClassificationOptions } from "../../utils/bookingClassification";
import { getMealTotals } from "../../utils/dateUtils";
import { isHousingAuthoritative } from "../../utils/masterImportMerge";
import {
  formatSecondaryContactPhone,
  getSecondaryContactLabel,
  isPersonalRetreatType,
} from "../../utils/secondaryContact";
import {
  applyAllergyChange,
  applyLodgingChange,
  applyLodgingUnknownToggle,
  applyUnknownCountToggle,
  buildImportedBookingSave,
  createImportedBookingFormState,
} from "../../utils/importedBookingForm";
import { LODGING_FORM_FIELDS } from "../../constants/bookingFormOptions";
import { hasLodgingRoomDetail } from "../../utils/lodgingUtils";

// One labelled field in the Create Booking form's style.
function Field({ label, icon: Icon, hint, full = false, children }) {
  return (
    <label className={`rental-field${full ? " rental-field-full" : ""}`}>
      <span>
        {Icon && <Icon className="rental-field-label-icon" />}
        {label}
        {hint && <small>{hint}</small>}
      </span>
      {children}
    </label>
  );
}

function SectionHeader({ icon: Icon, title, description }) {
  return (
    <header className="rental-section-header">
      <div className="rental-section-icon">
        <Icon />
      </div>
      <div>
        <h2>{title}</h2>
        {description && <p>{description}</p>}
      </div>
    </header>
  );
}

function MealTimeField({ label, name, value, options, help, onChange }) {
  const isListed = options.some((option) => option.value === value);

  return (
    <label className="rental-field rental-controlled-select-field">
      <span>{label}</span>
      <select name={name} value={value} onChange={onChange}>
        <option value="">Select {label.toLowerCase()}</option>
        {value && !isListed && (
          <option value={value}>Existing value: {formatTimeOptionLabel(value)}</option>
        )}
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <small className="rental-controlled-field-help">{help}</small>
    </label>
  );
}

export default function BookingDetailsEditForm({ booking, onSaveBooking, staffUsers = [] }) {
  const [isSaving, setIsSaving] = useState(false);
  const [wasSaved, setWasSaved] = useState(false);
  const [formData, setFormData] = useState(() => createImportedBookingFormState(booking));
  const [savedFormJson, setSavedFormJson] = useState(() =>
    JSON.stringify(createImportedBookingFormState(booking))
  );

  // Another booking opened: start from its saved values.
  const [formBookingId, setFormBookingId] = useState(booking.id);
  if (formBookingId !== booking.id) {
    const nextFormData = createImportedBookingFormState(booking);
    setFormBookingId(booking.id);
    setFormData(nextFormData);
    setSavedFormJson(JSON.stringify(nextFormData));
    setWasSaved(false);
  }

  const housingReadOnly = isHousingAuthoritative(booking) ? "Managed on the Housing tab" : "";

  const update = (change) => {
    setWasSaved(false);
    setFormData(change);
  };
  const updateValues = (values) => update((current) => ({ ...current, ...values }));

  // "Lodging not known yet?" clears the buildings entered, so it asks first.
  const toggleLodgingUnknown = () => {
    if (!formData.lodgingUnknown) {
      const entered = LODGING_FORM_FIELDS.filter(
        ({ name }) => String(formData[name] || "").trim() || formData.lodgingCountUnknown?.[name]
      );
      const roomText = String(formData.buildingsRooms || formData.roomName || "").trim();
      const what = entered.length ? entered.map((building) => building.label).join(", ") : roomText;
      if (what && !window.confirm(`Mark lodging as not known yet? This clears what's entered for ${what}.`)) return;
    }
    update((current) => applyLodgingUnknownToggle(current));
  };
  const handleChange = (event) => updateValues({ [event.target.name]: event.target.value });

  const handleMealToggle = (date, mealKey) =>
    update((current) => {
      const day = current.mealSchedule[date] || { breakfast: false, lunch: false, dinner: false };
      return {
        ...current,
        mealSchedule: { ...current.mealSchedule, [date]: { ...day, [mealKey]: !day[mealKey] } },
      };
    });

  const mealTotal = getMealTotals(formData).total;
  const ethnicHelp = ethnicBreakdownOptions.find(
    (option) => option.value === formData.ethnicBreakdown
  )?.description;
  const isArchive = formData.classification === "archive";

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (isSaving) return;

    setIsSaving(true);
    try {
      await onSaveBooking(buildImportedBookingSave(booking, formData));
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
            JSON.stringify(formData) !== savedFormJson ? "changes on the Edit tab" : undefined
          }
        >
          {/* GUEST GROUP */}
          <section className="rental-form-section">
            <SectionHeader icon={FaUsers} title="Guest Group" />

            <div className="rental-section-body">
              <label className="rental-personal-retreat-toggle">
                <input
                  type="checkbox"
                  checked={isPersonalRetreatType(formData.retreatType)}
                  onChange={(event) =>
                    updateValues({ retreatType: event.target.checked ? "Personal Retreat" : "" })
                  }
                />
                <span>Personal Retreat</span>
              </label>

              <div className="rental-field-grid">
                <Field label="Guest Group Name" full>
                  <input
                    type="text"
                    name="organizationName"
                    value={formData.organizationName}
                    onChange={handleChange}
                    placeholder="Example: Community Bible Church"
                  />
                </Field>

                <Field label="Primary Contact">
                  <input
                    type="text"
                    name="contactName"
                    value={formData.contactName}
                    onChange={handleChange}
                    placeholder="Contact person's name"
                  />
                </Field>

                <Field label="Retreat Type">
                  <select name="retreatType" value={formData.retreatType} onChange={handleChange}>
                    <option value="">Select retreat type</option>
                    {formData.retreatType && !retreatTypes.includes(formData.retreatType) && (
                      <option value={formData.retreatType}>
                        Existing value: {formData.retreatType}
                      </option>
                    )}
                    {retreatTypes.map((retreatType) => (
                      <option key={retreatType} value={retreatType}>
                        {retreatType}
                      </option>
                    ))}
                  </select>
                </Field>

                <div className="rental-stay-schedule rental-field-full">
                  {[
                    ["Arrival", "startDate", "arrivalTime"],
                    ["Departure", "endDate", "departureTime"],
                  ].map(([title, dateName, timeName]) => (
                    <div className="rental-stay-schedule-group" key={title}>
                      <span className="rental-stay-schedule-title">{title}</span>
                      <div className="rental-stay-schedule-fields">
                        <Field label="Date">
                          <input
                            type="date"
                            name={dateName}
                            value={formData[dateName]}
                            onChange={handleChange}
                          />
                        </Field>
                        <Field label="Time">
                          <TimeField
                            name={timeName}
                            value={formData[timeName]}
                            onChange={(value) => updateValues({ [timeName]: value })}
                          />
                        </Field>
                      </div>
                    </div>
                  ))}
                </div>

                <Field label="Phone">
                  <input
                    type="tel"
                    name="phone"
                    value={formData.phone}
                    onChange={handleChange}
                    placeholder="XXX-XXX-XXXX"
                    autoComplete="tel"
                  />
                </Field>

                <Field label="Email">
                  <input
                    type="email"
                    name="email"
                    value={formData.email}
                    onChange={handleChange}
                    placeholder="name@example.com"
                  />
                </Field>

                <Field label="Mailing Address" full>
                  <input
                    type="text"
                    name="mailingAddress"
                    value={formData.mailingAddress}
                    onChange={handleChange}
                    placeholder="Street, city, state, ZIP"
                  />
                </Field>
              </div>

              <div className="rental-subsection">
                <h3>{getSecondaryContactLabel(formData.retreatType)} (Optional)</h3>

                <div className="rental-field-grid">
                  <Field label={`${getSecondaryContactLabel(formData.retreatType)} Name`} full>
                    <input
                      type="text"
                      name="secondaryContactName"
                      value={formData.secondaryContactName}
                      onChange={handleChange}
                      autoComplete="section-secondary name"
                      placeholder="Additional contact person's name"
                    />
                  </Field>

                  <Field label={`${getSecondaryContactLabel(formData.retreatType)} Phone`}>
                    <input
                      type="tel"
                      name="secondaryContactPhone"
                      value={formData.secondaryContactPhone}
                      onChange={(event) =>
                        updateValues({
                          secondaryContactPhone: formatSecondaryContactPhone(event.target.value),
                        })
                      }
                      placeholder="XXX-XXX-XXXX"
                      inputMode="numeric"
                      autoComplete="section-secondary tel"
                      pattern="[0-9]{3}-[0-9]{3}-[0-9]{4}"
                      title="Enter a 10-digit phone number"
                    />
                  </Field>

                  <Field label={`${getSecondaryContactLabel(formData.retreatType)} Email`}>
                    <input
                      type="email"
                      name="secondaryContactEmail"
                      value={formData.secondaryContactEmail}
                      onChange={handleChange}
                      autoComplete="section-secondary email"
                      placeholder="name@example.com"
                    />
                  </Field>
                </div>
              </div>
            </div>
          </section>

          {/* GUEST INFORMATION */}
          <section className="rental-form-section">
            <SectionHeader icon={FaUsers} title="Guest Information" />

            <div className="rental-section-body">
              <div className="rental-subsection">
                <h3>Approximate Guests</h3>

                <div className="rental-field-grid rental-approx-guests-grid">
                  <Field label="Estimated Total Guests" icon={FaUsers} full>
                    <input
                      type="text"
                      name="attendeeCount"
                      value={formData.attendeeCount}
                      onChange={handleChange}
                      placeholder="Total estimated group size"
                    />
                  </Field>
                  {[
                    ["Adults", FaUser, "approxAdultGuests"],
                    ["Under 3", FaChild, "approxChildrenUnder3"],
                    ["Ages 3–17", FaChild, "approxChildren3to17"],
                    ["Min Guarantee", FaUserMinus, "minimumGuarantee"],
                    ["Max Guarantee", FaUserPlus, "maximumGuarantee"],
                  ].map(([label, icon, name]) => (
                    <Field label={label} icon={icon} key={name}>
                      <input type="number" min="0" name={name} value={formData[name]} onChange={handleChange} />
                    </Field>
                  ))}
                </div>
              </div>

              <div className="rental-subsection">
                <h3>Actual Guests</h3>

                <div className="rental-field-grid rental-actual-guests-grid">
                  {[
                    ["Adults", FaUser, "actualAdultGuests"],
                    ["Under 3", FaChild, "actualChildrenUnder3"],
                    ["Ages 3–17", FaChild, "actualChildren3to17"],
                  ].map(([label, icon, name]) => (
                    <Field label={label} icon={icon} key={name}>
                      <input type="number" min="0" name={name} value={formData[name]} onChange={handleChange} />
                    </Field>
                  ))}

                  <label className="rental-field">
                    <span>
                      <FaGlobeAmericas className="rental-field-label-icon" />
                      Ethnic Breakdown
                      <small>Optional</small>
                    </span>
                    <select name="ethnicBreakdown" value={formData.ethnicBreakdown} onChange={handleChange}>
                      {formData.ethnicBreakdown && !ethnicHelp && (
                        <option value={formData.ethnicBreakdown}>
                          Existing value: {formData.ethnicBreakdown}
                        </option>
                      )}
                      {ethnicBreakdownOptions.map((option) => (
                        <option value={option.value} key={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                    {ethnicHelp && <small className="ethnic-breakdown-help">{ethnicHelp}</small>}
                  </label>
                </div>
              </div>

              <div className="rental-subsection rental-day-campers-subsection">
                <h3>Day Campers</h3>

                <div className="rental-field-grid rental-day-campers-grid">
                  <Field label="# of Day Campers">
                    <input type="number" min="0" step="1" name="dayCamperCount" value={formData.dayCamperCount} onChange={handleChange} placeholder="0" />
                  </Field>
                  <Field label="# of Meals per Camper">
                    <input type="number" min="0" step="1" name="dayCamperMeals" value={formData.dayCamperMeals} onChange={handleChange} placeholder="0" />
                  </Field>
                </div>
              </div>

              <div className="rental-subsection">
                <h3>Rates & Stay</h3>

                <div className="rental-field-grid rental-field-grid-4">
                  {[
                    ["Adult Rate Quoted", "adultRateQuoted"],
                    ["Child Rate Quoted", "childRateQuoted"],
                  ].map(([label, name]) => (
                    <Field label={label} key={name}>
                      <div className="rental-currency-input">
                        <span className="rental-currency-symbol">$</span>
                        <input type="number" step="0.01" min="0" name={name} value={formData[name]} onChange={handleChange} />
                      </div>
                    </Field>
                  ))}

                  <Field label="# of Nights" icon={FaMoon}>
                    <input type="number" min="0" name="nights" value={formData.nights} onChange={handleChange} />
                  </Field>

                  {/* Counted from the meal grid once it has meals; imported counts stay editable until then. */}
                  {mealTotal > 0 ? (
                    <Field label="# of Meals" icon={FaUtensils} hint="Auto-calculated">
                      <input type="number" min="0" value={mealTotal} readOnly />
                    </Field>
                  ) : (
                    <Field label="# of Meals" icon={FaUtensils}>
                      <input type="number" min="0" name="mealCount" value={formData.mealCount} onChange={handleChange} />
                    </Field>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* INQUIRY + PAYMENT */}
          <section className="rental-form-section">
            <SectionHeader
              icon={FaDollarSign}
              title="Inquiry & Payment"
              description="Contract, deposit and insurance progress is tracked in the guest portal."
            />

            <div className="rental-section-body">
              <div className="rental-field-grid">
                <Field label="Inquiry Date">
                  <input type="date" name="inquiryDate" value={formData.inquiryDate} onChange={handleChange} />
                </Field>

                <Field label="Deposit Amount">
                  <input type="number" step="0.01" min="0" name="depositAmount" value={formData.depositAmount} onChange={handleChange} placeholder="$" />
                </Field>

                <Field label="Payment Method" full>
                  <select name="paymentMethod" value={formData.paymentMethod} onChange={handleChange}>
                    <option value="">Select payment method</option>
                    {formData.paymentMethod && !paymentMethods.includes(formData.paymentMethod) && (
                      <option value={formData.paymentMethod}>
                        Existing value: {formData.paymentMethod}
                      </option>
                    )}
                    {paymentMethods.filter(Boolean).map((method) => (
                      <option value={method} key={method}>
                        {method}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
            </div>
          </section>

          {/* MEALS */}
          <section className="rental-form-section">
            <SectionHeader icon={FaUtensils} title="Meals" />

            <div className="rental-section-body">
              <div className="rental-subsection">
                <MealScheduleGrid
                  startDate={formData.startDate}
                  endDate={formData.endDate}
                  mealSchedule={formData.mealSchedule}
                  onToggle={handleMealToggle}
                />

                <div className="rental-field-grid rental-field-grid-3 rental-controlled-meal-times">
                  <MealTimeField label="Breakfast Time" name="breakfastTime" value={formData.breakfastTime} options={breakfastTimeOptions} help="6:00 AM–9:30 AM in 15-minute increments" onChange={handleChange} />
                  <MealTimeField label="Lunch Time" name="lunchTime" value={formData.lunchTime} options={lunchTimeOptions} help="11:30 AM–1:30 PM in 15-minute increments" onChange={handleChange} />
                  <MealTimeField label="Dinner Time" name="dinnerTime" value={formData.dinnerTime} options={dinnerTimeOptions} help="5:00 PM–7:00 PM in 15-minute increments" onChange={handleChange} />
                </div>

                <AllergyListField
                  allergies={formData.allergies}
                  onChange={(allergies) => update((current) => applyAllergyChange(current, { allergies }))}
                >
                  <label className="rental-allergy-notes">
                    <span>Additional Allergy Notes</span>
                    <textarea
                      rows="3"
                      value={formData.allergyNotes}
                      onChange={(event) =>
                        update((current) => applyAllergyChange(current, { allergyNotes: event.target.value }))
                      }
                      placeholder="Severity, exceptions, cross-contamination concerns, or other details."
                    />
                  </label>
                </AllergyListField>

                <Field label="Other Meal Notes">
                  <textarea
                    name="mealNotes"
                    rows="3"
                    value={formData.mealNotes}
                    onChange={handleChange}
                    placeholder="Skipped meals, timing notes, food service details, etc."
                  />
                </Field>
              </div>
            </div>
          </section>

          {/* ACTIVITIES */}
          <section className="rental-form-section">
            <SectionHeader icon={FaCalendarAlt} title="Activities" />

            <div className="rental-section-body">
              <ActivityListField
                activities={formData.activityRows}
                onChange={(activityRows) => updateValues({ activityRows })}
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

          {/* FACILITIES */}
          <section className="rental-form-section">
            <SectionHeader icon={FaUsers} title="Facilities" description="Facility preparation tasks and assigned staff." />

            <div className="rental-section-body">
              <FacilityListField
                facilities={formData.facilities}
                staffUsers={staffUsers}
                onChange={(facilities) => updateValues({ facilities })}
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

          {/* LODGING */}
          <section className="rental-form-section">
            <SectionHeader icon={FaBed} title="Lodging & Linens" description="Guest assignments and linen requirements." />

            <div className="rental-section-body">
              <LodgingLinensFields
                values={{ ...formData, linenSets: formData.linenFullSets }}
                onChange={(name, value) =>
                  update((current) => applyLodgingChange(current, booking, name, value))
                }
                onToggleUnknownCount={(name) =>
                  update((current) => applyUnknownCountToggle(current, booking, name))
                }
                // Not offered once the Housing tab has room detail this form can't clear.
                onToggleLodgingUnknown={
                  formData.lodgingUnknown || !hasLodgingRoomDetail(booking.rentalFormDetails)
                    ? toggleLodgingUnknown
                    : undefined
                }
              />
            </div>
          </section>

          {/* BOOKING */}
          <section className="rental-form-section">
            <SectionHeader
              icon={FaFileContract}
              title="Booking"
              description="Mark a cancellation or waitlist here. Contract, deposit and other progress is tracked in the guest portal."
            />

            <div className="rental-section-body">
              <div className="rental-field-grid">
                <Field label="Booking" hint={isArchive ? "Archive records cannot be reclassified" : ""}>
                  <select name="classification" value={formData.classification} onChange={handleChange} disabled={isArchive}>
                    {getBookingClassificationOptions(booking).map((option) => (
                      <option value={option.value} key={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
            </div>
          </section>

          {/* NOTES */}
          <section className="rental-form-section">
            <SectionHeader icon={FaFileContract} title="Additional Notes" description="Other information staff should know." />

            <div className="rental-section-body">
              <Field label="Booking Notes">
                <textarea
                  name="notes"
                  rows="6"
                  value={formData.notes}
                  onChange={handleChange}
                  placeholder="Special arrangements, accessibility needs, follow-up items, questions, or other information."
                />
              </Field>
            </div>
          </section>

          {/* SPREADSHEET COLUMNS: imported bookings only */}
          <section className="rental-form-section">
            <SectionHeader
              icon={FaTable}
              title="Spreadsheet Fields"
              description="Columns from the imported spreadsheet. Lodging, linens and the allergy list above update them when they change."
            />

            <div className="rental-section-body">
              <div className="rental-subsection">
                <h3>Lodging</h3>

                <div className="rental-field-grid rental-field-grid-3">
                  <Field label="Assigned Room / Area" hint={housingReadOnly}>
                    <input type="text" name="roomName" value={formData.roomName} onChange={handleChange} disabled={Boolean(housingReadOnly)} />
                  </Field>
                  <Field label="Buildings / Rooms" hint={housingReadOnly}>
                    <input type="text" name="buildingsRooms" value={formData.buildingsRooms} onChange={handleChange} disabled={Boolean(housingReadOnly)} />
                  </Field>
                  <Field label="Linen Sets">
                    <input type="text" name="linenSets" value={formData.linenSets} onChange={handleChange} />
                  </Field>
                </div>
              </div>

              <div className="rental-subsection">
                <h3>Meals & Program</h3>

                <div className="rental-field-grid">
                  {[
                    ["Meals", "meals"],
                    ["Food Allergies", "foodAllergies"],
                    ["Activities", "activities"],
                    ["Need To Know", "needToKnow"],
                  ].map(([label, name]) => (
                    <Field label={label} key={name}>
                      <textarea name={name} rows="3" value={formData[name]} onChange={handleChange} />
                    </Field>
                  ))}
                </div>
              </div>

              <div className="rental-subsection">
                <h3>Counts & Billing</h3>

                <div className="rental-field-grid rental-field-grid-3">
                  {[
                    ["# Persons", "persons"],
                    ["Camper Days", "camperDays"],
                    ["Usage Fee", "usageFee"],
                    ["$ Lodging", "lodgingCost"],
                    ["$ Food", "foodCost"],
                    ["$ Misc.", "miscCost"],
                  ].map(([label, name]) => (
                    <Field label={label} key={name}>
                      <input type="text" name={name} value={formData[name]} onChange={handleChange} />
                    </Field>
                  ))}
                </div>
              </div>
            </div>
          </section>

          <div className="form-actions" data-tutorial-target="booking-edit-actions">
            <button type="submit" disabled={isSaving} data-tutorial-guard>
              {isSaving ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </form>
      </section>
    </main>
  );
}

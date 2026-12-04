import TimeField from "./TimeField";

const EMPTY_FACILITY = { date: "", time: "", task: "", assignedTo: "", notes: "" };

// Active staff, plus a name already saved on the row so it is never lost.
function getFacilityStaffOptions(staffUsers, currentValue) {
  const names = staffUsers
    .filter((user) => user.active !== false)
    .map((user) => String(user.name || "").trim())
    .filter(Boolean);
  const current = String(currentValue || "").trim();

  return [...new Set(current ? [...names, current] : names)];
}

// Facility task rows, shared by the Create Booking and Edit forms.
export default function FacilityListField({ facilities, staffUsers = [], onChange, children }) {
  const changeFacility = (index, field, value) =>
    onChange(
      facilities.map((facility, facilityIndex) =>
        facilityIndex === index ? { ...facility, [field]: value } : facility
      )
    );

  const removeFacility = (index) => {
    const remaining = facilities.filter((_, facilityIndex) => facilityIndex !== index);
    onChange(remaining.length > 0 ? remaining : [EMPTY_FACILITY]);
  };

  return (
    <div className="rental-field rental-allergies-field">
      <span>Facility Task Schedule</span>

      <div className="rental-allergy-headings rental-facility-headings">
        <span>Date</span>
        <span>Time</span>
        <span>Task</span>
        <span>Assigned To</span>
        <span></span>
      </div>

      <div className="rental-allergy-list">
        {facilities.map((facility, index) => (
          <div className="rental-allergy-row rental-facility-row" key={index}>
            <input
              type="date"
              value={facility.date}
              onChange={(event) => changeFacility(index, "date", event.target.value)}
            />

            <TimeField
              value={facility.time}
              onChange={(value) => changeFacility(index, "time", value)}
            />

            <input
              type="text"
              value={facility.task}
              placeholder="Example: Setup keyboard in Bethel"
              onChange={(event) => changeFacility(index, "task", event.target.value)}
            />

            {/* Same staff list as Checklists and Staff Assignments (AUDIT-043). */}
            <select
              value={facility.assignedTo || ""}
              aria-label="Staff member"
              onChange={(event) => changeFacility(index, "assignedTo", event.target.value)}
            >
              <option value="">Unassigned</option>
              {getFacilityStaffOptions(staffUsers, facility.assignedTo).map((name) => (
                <option value={name} key={name}>
                  {name}
                </option>
              ))}
            </select>

            <button
              type="button"
              className="rental-allergy-remove"
              onClick={() => removeFacility(index)}
            >
              ×
            </button>
          </div>
        ))}
      </div>

      <button
        type="button"
        className="rental-allergy-add-below"
        onClick={() => onChange([...facilities, EMPTY_FACILITY])}
      >
        + Add facility task
      </button>

      {children}
    </div>
  );
}

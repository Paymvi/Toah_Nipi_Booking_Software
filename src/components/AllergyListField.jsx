import { allergyOptionGroups } from "../constants/bookingFormOptions";

const EMPTY_ALLERGY = { name: "", count: "" };

// Allergy rows (# guests + restriction), shared by the Create Booking and Edit forms.
export default function AllergyListField({ allergies, onChange, children }) {
  const changeAllergy = (index, field, value) =>
    onChange(
      allergies.map((allergy, allergyIndex) =>
        allergyIndex === index ? { ...allergy, [field]: value } : allergy
      )
    );

  const removeAllergy = (index) => {
    const remaining = allergies.filter((_, allergyIndex) => allergyIndex !== index);
    onChange(remaining.length > 0 ? remaining : [EMPTY_ALLERGY]);
  };

  return (
    <div className="rental-field rental-allergies-field">
      <span>Allergies / Dietary Restrictions</span>

      <div className="rental-allergy-headings">
        <span># Guests</span>
        <span>Allergy or dietary restriction</span>
        <span></span>
      </div>

      <div className="rental-allergy-list">
        {allergies.map((allergy, index) => (
          <div className="rental-allergy-row" key={index}>
            <input
              type="number"
              min="1"
              value={allergy.count}
              onChange={(event) => changeAllergy(index, "count", event.target.value)}
              placeholder="1"
            />

            <select
              value={allergy.name}
              onChange={(event) => changeAllergy(index, "name", event.target.value)}
            >
              <option value="">Select allergy or dietary restriction</option>

              {allergy.name &&
                !allergyOptionGroups.some((group) =>
                  group.options.includes(allergy.name)
                ) && (
                  <option value={allergy.name}>
                    Existing value: {allergy.name}
                  </option>
                )}

              {allergyOptionGroups.map((group) => (
                <optgroup key={group.label} label={group.label}>
                  {group.options.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>

            <div className="rental-allergy-actions">
              {allergies.length > 1 && (
                <button
                  type="button"
                  className="rental-allergy-remove"
                  onClick={() => removeAllergy(index)}
                  aria-label="Remove allergy"
                  title="Remove allergy"
                >
                  ×
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      <button
        type="button"
        className="rental-allergy-add-below"
        onClick={() => onChange([...allergies, EMPTY_ALLERGY])}
      >
        + Add another allergy
      </button>

      {children}
    </div>
  );
}

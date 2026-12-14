import { useState } from "react";
import { allergyOptionGroups } from "../constants/bookingFormOptions";
import { getFilledAllergies, parseAllergyText } from "../utils/allergyText";

const EMPTY_ALLERGY = { name: "", count: "" };

// Allergy rows (# guests + restriction), shared by the Create Booking and Edit forms.
export default function AllergyListField({ allergies, onChange, children }) {
  const [pastedText, setPastedText] = useState("");
  const [fillMessage, setFillMessage] = useState("");

  // Pasted rows go after the filled rows; a name already listed is skipped.
  const fillFromText = () => {
    const filled = getFilledAllergies(allergies);
    const listed = new Set(filled.map((allergy) => allergy.name));
    const parsed = parseAllergyText(pastedText).filter((row) => !listed.has(row.name));
    if (parsed.length === 0) {
      setFillMessage("Nothing new to add.");
      return;
    }

    onChange([...filled, ...parsed.map(({ name, count }) => ({ name, count }))]);
    setPastedText("");
    const unmatched = parsed.filter((row) => !row.matched).length;
    setFillMessage(
      `Added ${parsed.length} row${parsed.length === 1 ? "" : "s"}.` +
        (unmatched
          ? ` ${unmatched} not recognised: shown as "Existing value", pick the right option.`
          : " Check them before saving.")
    );
  };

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

      <div className="rental-allergy-paste">
        <textarea
          rows="2"
          value={pastedText}
          onChange={(event) => setPastedText(event.target.value)}
          aria-label="Paste allergy text"
          placeholder={'Paste allergy text, e.g. "2 nut, 1 GF, 3 vegetarian"'}
        />
        <button
          type="button"
          className="rental-allergy-add-below"
          onClick={fillFromText}
          disabled={!pastedText.trim()}
        >
          Fill list from text
        </button>
        {fillMessage && <small className="rental-controlled-field-help">{fillMessage}</small>}
      </div>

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

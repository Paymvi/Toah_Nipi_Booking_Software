import { FaQuestionCircle } from "react-icons/fa";

import { LODGING_FORM_FIELDS } from "../constants/bookingFormOptions";

/*
  Building counts and linens, shared by the Create Booking and Edit forms.
  values uses the Create Booking form's names (lodgingBethel, linenOption,
  linenSets = full sets, linenPieces); onChange(name, value).

  The booking form also passes the two "don't know yet" choices:
    onToggleLodgingUnknown  nothing about lodging is known (values.lodgingUnknown)
    onToggleUnknownCount    a building is used, number not known
                            (values.lodgingCountUnknown[field])
  Forms that don't pass them look exactly as before.
*/
export default function LodgingLinensFields({
  values,
  onChange,
  onToggleLodgingUnknown,
  onToggleUnknownCount,
}) {
  const change = (event) => onChange(event.target.name, event.target.value);
  const noLinens = values.linenOption === "No";
  const lodgingUnknown = Boolean(onToggleLodgingUnknown && values.lodgingUnknown);
  const unknownCounts = values.lodgingCountUnknown || {};

  return (
    <>
      {onToggleLodgingUnknown && (
        <div className={`rental-lodging-unknown-bar${lodgingUnknown ? " is-on" : ""}`}>
          <button
            type="button"
            className="rental-lodging-unknown-toggle"
            aria-pressed={lodgingUnknown}
            onClick={onToggleLodgingUnknown}
          >
            <FaQuestionCircle aria-hidden="true" />
            {lodgingUnknown ? "✓ Lodging not known yet" : "Lodging not known yet?"}
          </button>
          <span>
            <span className="rental-lodging-unknown-arrow" aria-hidden="true">← </span>
            {lodgingUnknown
              ? "Buildings are marked as undecided. Click again to add buildings."
              : "Click if buildings are still undecided"}
          </span>
        </div>
      )}

      {!lodgingUnknown && (
        <div className="rental-lodging-grid">
          {LODGING_FORM_FIELDS.map((building) => {
            const countUnknown = Boolean(onToggleUnknownCount && unknownCounts[building.name]);
            return (
              <div className={`rental-lodging-field${countUnknown ? " is-count-unknown" : ""}`} key={building.name}>
                <label className="rental-lodging-info" htmlFor={`lodging-count-${building.name}`}>
                  {building.image && (
                    <img className="rental-lodging-image" src={building.image} alt="" />
                  )}

                  <span className="rental-lodging-text">
                    <strong>{building.label}</strong>
                    {building.capacity && <small>Capacity {building.capacity}</small>}
                  </span>
                </label>

                <input
                  id={`lodging-count-${building.name}`}
                  type="number"
                  min="0"
                  name={building.name}
                  value={values[building.name] || ""}
                  onChange={change}
                  placeholder={countUnknown ? "?" : "0"}
                  aria-label={`${building.label} guests`}
                />

                {onToggleUnknownCount && (
                  <button
                    type="button"
                    className="rental-lodging-count-unknown"
                    aria-pressed={countUnknown}
                    onClick={() => onToggleUnknownCount(building.name)}
                  >
                    {countUnknown ? "✓ Staying here, number of guests TBD" : "Staying here, but number unknown?"}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      <div className="rental-subsection">
        <h3>Linens</h3>

        <div className="rental-field-grid rental-linen-grid">
          <label className="rental-field">
            <span>Linen Option</span>

            <select name="linenOption" value={values.linenOption} onChange={change}>
              <option value="No">No linens</option>
              <option value="All">Linens for all guests</option>
              <option value="Some">Linens for some guests</option>
            </select>
          </label>

          <label className="rental-field">
            <span># of Full Sets</span>

            <input
              type="number"
              min="0"
              name="linenSets"
              value={values.linenSets || ""}
              onChange={change}
              disabled={noLinens}
            />
          </label>

          <label className="rental-field">
            <span># of Linen Pieces</span>

            <input
              type="number"
              min="0"
              name="linenPieces"
              value={values.linenPieces || ""}
              onChange={change}
              disabled={noLinens}
            />
          </label>
        </div>
      </div>
    </>
  );
}

import { LODGING_FORM_FIELDS } from "../constants/bookingFormOptions";

/*
  Building counts and linens, shared by the Create Booking and Edit forms.
  values uses the Create Booking form's names (lodgingBethel, linenOption,
  linenSets = full sets, linenPieces); onChange(name, value).
*/
export default function LodgingLinensFields({ values, onChange }) {
  const change = (event) => onChange(event.target.name, event.target.value);
  const noLinens = values.linenOption === "No";

  return (
    <>
      <div className="rental-lodging-grid">
        {LODGING_FORM_FIELDS.map((building) => (
          <label className="rental-lodging-field" key={building.name}>
            <div className="rental-lodging-info">
              {building.image && (
                <img className="rental-lodging-image" src={building.image} alt="" />
              )}

              <span className="rental-lodging-text">
                <strong>{building.label}</strong>
                {building.capacity && <small>Capacity {building.capacity}</small>}
              </span>
            </div>

            <input
              type="number"
              min="0"
              name={building.name}
              value={values[building.name] || ""}
              onChange={change}
              placeholder="0"
            />
          </label>
        ))}
      </div>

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

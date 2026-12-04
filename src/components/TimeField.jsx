import { useState } from "react";
import { formatMealTime, normalizeServiceTime } from "../utils/mealPlan";

// Free-typed time ("3pm", "15:00"); saved normalized when it parses.
export default function TimeField({ value, onChange, ...rest }) {
  const [draft, setDraft] = useState(null);
  const shown = draft ?? (normalizeServiceTime(value) ? formatMealTime(value) : value || "");

  return (
    <input
      {...rest}
      type="text"
      placeholder="e.g. 3pm"
      value={shown}
      onChange={(event) => {
        const typed = event.target.value;
        setDraft(typed);
        onChange(normalizeServiceTime(typed) || typed.trim());
      }}
      onBlur={() => setDraft(null)}
    />
  );
}

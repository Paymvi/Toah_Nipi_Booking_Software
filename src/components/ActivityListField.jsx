import TimeField from "./TimeField";
import { activityOptions } from "../constants/bookingFormOptions";

const EMPTY_ACTIVITY = { date: "", time: "", activity: "" };

// Activity rows (date, time, activity), shared by the Create Booking and Edit forms.
export default function ActivityListField({ activities, onChange, children }) {
  const changeActivity = (index, field, value) =>
    onChange(
      activities.map((activity, activityIndex) =>
        activityIndex === index ? { ...activity, [field]: value } : activity
      )
    );

  const removeActivity = (index) => {
    const remaining = activities.filter((_, activityIndex) => activityIndex !== index);
    onChange(remaining.length > 0 ? remaining : [EMPTY_ACTIVITY]);
  };

  return (
    <div className="rental-field rental-allergies-field">
      <span>Activity Schedule</span>

      <p className="rental-controlled-data-note">
        Choose from the standardized activity list.
        Add another row when the group has more than one activity.
      </p>

      <div className="rental-allergy-headings">
        <span>Date</span>
        <span>Time</span>
        <span>Activity</span>
        <span></span>
      </div>

      <div className="rental-allergy-list">
        {activities.map((activity, index) => (
          <div className="rental-allergy-row rental-activity-row" key={index}>
            <input
              type="date"
              value={activity.date}
              onChange={(event) => changeActivity(index, "date", event.target.value)}
            />

            <TimeField
              value={activity.time}
              onChange={(value) => changeActivity(index, "time", value)}
            />

            <select
              value={activity.activity}
              onChange={(event) => changeActivity(index, "activity", event.target.value)}
            >
              <option value="">Select activity</option>

              {activity.activity && !activityOptions.includes(activity.activity) && (
                <option value={activity.activity}>
                  Existing value: {activity.activity}
                </option>
              )}

              {activityOptions.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>

            <div className="rental-allergy-actions">
              {activities.length > 1 && (
                <button
                  type="button"
                  className="rental-allergy-remove"
                  onClick={() => removeActivity(index)}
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
        onClick={() => onChange([...activities, EMPTY_ACTIVITY])}
      >
        + Add another activity
      </button>

      {children}
    </div>
  );
}

import { MEAL_TYPES } from "../constants/mealConstants";
import {
  formatMealScheduleDate,
  getMealTotals,
  getStayDates,
} from "../utils/dateUtils";

// Meals-by-day checkboxes, shared by the Create Booking and Edit forms.
export default function MealScheduleGrid({ startDate, endDate, mealSchedule, onToggle }) {
  const stayDates = getStayDates(startDate, endDate);
  const mealTotals = getMealTotals({ startDate, endDate, mealSchedule });

  return (
    <div className="rental-meal-schedule">

      <div className="rental-meal-schedule-header">
        <div>
          <h4>Meals by Day</h4>

        </div>

        <div className="rental-meal-total-badge">
          <strong>
            {mealTotals.total}
          </strong>

          <span>
            {mealTotals.total === 1
              ? "meal"
              : "meals"}
          </span>
        </div>
      </div>


      {!startDate ||
      !endDate ? (
        <div className="rental-meal-schedule-empty">
          Choose an arrival and departure
          date above to build the meal
          schedule.
        </div>
      ) : stayDates.length === 0 ? (
        <div className="rental-meal-schedule-empty">
          The departure date must be on or
          after the arrival date.
        </div>
      ) : (
        <div className="rental-meal-table-wrap">
          <table className="rental-meal-table">

            <thead>
              <tr>
                <th>Date</th>

                {MEAL_TYPES.map((meal) => (
                  <th key={meal.key}>
                    <strong>
                      {meal.shortLabel}
                    </strong>

                    <span>
                      {meal.label}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>


            <tbody>
              {stayDates.map((date) => (
                <tr key={date}>

                  <td className="rental-meal-date">
                    <strong>
                      {formatMealScheduleDate(
                        date
                      )}
                    </strong>
                  </td>


                  {MEAL_TYPES.map((meal) => {
                    const checked =
                      Boolean(
                        mealSchedule?.[
                            date
                          ]?.[meal.key]
                      );

                    return (
                      <td key={meal.key}>
                        <label
                          className="rental-meal-checkbox"
                          title={`${meal.label} - ${formatMealScheduleDate(
                            date
                          )}`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              onToggle(
                                date,
                                meal.key
                              )
                            }
                            aria-label={`${meal.label} on ${formatMealScheduleDate(
                              date
                            )}`}
                          />

                          <span
                            aria-hidden="true"
                          />
                        </label>
                      </td>
                    );
                  })}

                </tr>
              ))}
            </tbody>


            <tfoot>
              <tr>
                <th>Totals</th>

                <td>
                  {mealTotals.breakfast}
                </td>

                <td>
                  {mealTotals.lunch}
                </td>

                <td>
                  {mealTotals.dinner}
                </td>
              </tr>
            </tfoot>

          </table>
        </div>
      )}

    </div>
  );
}

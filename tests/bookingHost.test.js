import test from "node:test";
import assert from "node:assert/strict";
import { getBookingHost, withBookingHost } from "../src/utils/bookingHost.js";

const meal = { id: "m", role: "Meals", assignedTo: "Ann", notes: "" };

test("host is set, replaced in place, and cleared without touching other assignments", () => {
  assert.equal(getBookingHost({}), "");

  const set = withBookingHost({ programLogisticsAssignments: [meal] }, " Bo ");
  assert.equal(getBookingHost({ programLogisticsAssignments: set }), "Bo");
  assert.equal(set.length, 2);

  const changed = withBookingHost({ programLogisticsAssignments: set }, "Cy");
  assert.equal(changed.length, 2);
  assert.equal(changed[0].id, set[0].id);

  assert.deepEqual(withBookingHost({ programLogisticsAssignments: changed }, ""), [meal]);
});

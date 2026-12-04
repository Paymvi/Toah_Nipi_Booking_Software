/*
  A booking's host is a staff assignment with role "Host" in
  programLogisticsAssignments, so it needs no new column and shows on the
  Staff Assignments tab and the Jobs page like any other assignment.
*/
export const HOST_ROLE = "Host";

function getAssignments(booking) {
  return Array.isArray(booking?.programLogisticsAssignments)
    ? booking.programLogisticsAssignments
    : [];
}

export function getBookingHost(booking) {
  const host = getAssignments(booking).find((assignment) => assignment?.role === HOST_ROLE);

  return String(host?.assignedTo || "").trim();
}

// The booking's assignments with exactly one Host (or none when hostName is blank).
export function withBookingHost(booking, hostName) {
  const assignments = getAssignments(booking);
  const name = String(hostName || "").trim();
  const existingHost = assignments.find((assignment) => assignment?.role === HOST_ROLE);
  const others = assignments.filter((assignment) => assignment?.role !== HOST_ROLE);

  if (!name) return others;

  return [
    {
      notes: "",
      ...existingHost,
      id: existingHost?.id || `program-assignment-host-${Date.now()}`,
      role: HOST_ROLE,
      assignedTo: name,
    },
    ...others,
  ];
}

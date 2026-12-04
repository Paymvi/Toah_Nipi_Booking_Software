import { useState } from "react";
import { FaUserTie } from "react-icons/fa";
import { getBookingHost, withBookingHost } from "../utils/bookingHost";
import "../styles/components/HostSelect.css";

// Dropdown of active staff. A saved name no longer in the list stays selectable so it is not lost.
export default function HostSelect({ value = "", staffUsers = [], onChange, disabled = false, className = "" }) {
  const names = staffUsers.filter((user) => user.active !== false).map((user) => user.name).filter(Boolean);
  if (value && !names.includes(value)) names.unshift(value);

  return (
    <label className={`host-select${value ? " has-host" : ""} ${className}`.trim()}>
      <span className="host-select-label">
        <FaUserTie aria-hidden="true" />
        Host
      </span>
      <select value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)}>
        <option value="">No host assigned</option>
        {names.map((name) => (
          <option key={name} value={name}>{name}</option>
        ))}
      </select>
    </label>
  );
}

// Saves the host on change, for places that show a saved booking (detail header, calendar).
export function BookingHostSelect({ booking, onSaveBooking, staffUsers, className }) {
  const [pendingHost, setPendingHost] = useState(null);

  const saveHost = async (hostName) => {
    setPendingHost(hostName);
    try {
      await onSaveBooking({ ...booking, programLogisticsAssignments: withBookingHost(booking, hostName) });
    } catch {
      // The save function already told the user why.
    } finally {
      setPendingHost(null);
    }
  };

  return (
    <HostSelect
      className={className}
      value={pendingHost ?? getBookingHost(booking)}
      staffUsers={staffUsers}
      disabled={pendingHost !== null || !onSaveBooking}
      onChange={saveHost}
    />
  );
}

import { bookingToDbRow, dbRowToBooking } from "./bookingMapping.js";
import {
  BookingSaveConflictError,
  BookingSaveNotFoundError,
  BookingSaveNotPermittedError,
} from "./bookingSave.js";
import { isMissingTable } from "./backupData.js";

/*
  Draft bookings (supabase/migrations/20261204000100_booking_drafts.sql).

  A draft is the Create Booking form as staff left it, in its own table, so
  no calendar, report, email, portal or occupancy check ever sees it. Its id
  becomes the booking's id when it is completed.

  Saves use the same rule as bookings (bookingSave.js): an existing draft is
  updated only if nobody saved it since it was loaded (updated_at), so two
  people editing one draft can't silently overwrite each other.

  The client is a parameter so this can be tested without Supabase.
*/

const DRAFTS_TABLE = "booking_drafts";

export const DRAFTS_NOT_SET_UP_MESSAGE =
  "Draft bookings are not set up in this database yet. An administrator needs to run supabase/migrations/20261204000100_booking_drafts.sql.";

function draftError(error) {
  if (isMissingTable(error) || ["PGRST202", "42883"].includes(error?.code)) {
    return new BookingSaveNotPermittedError(DRAFTS_NOT_SET_UP_MESSAGE);
  }
  return error;
}

function rowToDraft(row) {
  return {
    id: row.id,
    form: row.form && typeof row.form === "object" ? row.form : {},
    createdAt: row.created_at || "",
    updatedAt: row.updated_at || "",
  };
}

export async function fetchDraftsWithClient(client) {
  const { data, error } = await client
    .from(DRAFTS_TABLE)
    .select("*")
    .order("updated_at", { ascending: false })
    .limit(1000);
  if (error) throw draftError(error);
  return (data || []).map(rowToDraft);
}

// draft: { id, form, updatedAt }. No updatedAt means a new draft.
export async function saveDraftWithClient(client, { id, form, updatedAt = "" }) {
  if (!updatedAt) {
    const { data, error } = await client
      .from(DRAFTS_TABLE)
      .insert({ id, form })
      .select();
    if (error?.code === "23505") {
      throw new BookingSaveConflictError(
        "A draft with this ID already exists. Open it from Draft Bookings instead."
      );
    }
    if (error) throw draftError(error);
    // The database skips a draft whose id is already a booking.
    if (!Array.isArray(data) || data.length !== 1) {
      throw new BookingSaveNotFoundError(
        "This draft has already been completed as a booking, so it was not saved again."
      );
    }
    return rowToDraft(data[0]);
  }

  const { data, error } = await client
    .from(DRAFTS_TABLE)
    .update({ form })
    .eq("id", id)
    .eq("updated_at", updatedAt)
    .select();
  if (error) throw draftError(error);
  if (Array.isArray(data) && data.length === 1) return rowToDraft(data[0]);

  const { data: latest, error: latestError } = await client
    .from(DRAFTS_TABLE)
    .select("updated_at")
    .eq("id", id)
    .limit(1);
  if (latestError) throw draftError(latestError);
  if (!Array.isArray(latest) || latest.length === 0) {
    throw new BookingSaveNotFoundError(
      "This draft no longer exists. Someone may have completed or deleted it. Your changes were not saved."
    );
  }
  if (latest[0].updated_at !== updatedAt) {
    throw new BookingSaveConflictError(
      "Someone else saved this draft after you opened it. Your changes were not saved."
    );
  }
  throw new BookingSaveNotPermittedError(
    "The database did not accept this draft. Your account may not have permission to edit bookings."
  );
}

// Deletes only the version shown, so a draft someone just changed is kept.
export async function deleteDraftWithClient(client, { id, updatedAt }) {
  const { data, error } = await client
    .from(DRAFTS_TABLE)
    .delete()
    .eq("id", id)
    .eq("updated_at", updatedAt)
    .select("id");
  if (error) throw draftError(error);
  if (!Array.isArray(data) || data.length === 0) {
    throw new BookingSaveConflictError(
      "The draft was not deleted. Someone may have changed, completed or deleted it, or your account cannot delete drafts. Reload Draft Bookings to see its latest state."
    );
  }
}

/*
  One database transaction: the draft is removed and the booking inserted
  under the draft's id. Run only after the normal booking validation and
  lodging checks have passed.
*/
export async function completeDraftWithClient(client, { id, updatedAt }, booking) {
  const row = bookingToDbRow({ ...booking, id });
  const { data, error } = await client.rpc("complete_booking_draft", {
    p_draft_id: id,
    p_updated_at: updatedAt,
    p_booking: row,
  });
  if (error) {
    if (error.code === "40001") throw new BookingSaveConflictError(error.message);
    if (error.code === "P0002") throw new BookingSaveNotFoundError(error.message);
    if (error.code === "42501") throw new BookingSaveNotPermittedError(error.message);
    if (error.code === "23505") {
      throw new BookingSaveConflictError(
        "A booking with this draft's ID already exists, so it was not created twice. Reload the booking list to see it."
      );
    }
    throw draftError(error);
  }
  return dbRowToBooking(data);
}

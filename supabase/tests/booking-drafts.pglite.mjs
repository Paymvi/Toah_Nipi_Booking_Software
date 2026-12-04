// Draft bookings migration against an in-process Postgres (PGlite): the real
// migration file and the real base setup blocks, fictional rows only.
// Nothing leaves this process.
//
//   npm install --no-save @electric-sql/pglite
//   node supabase/tests/booking-drafts.pglite.mjs
//
// (PGLITE_MODULE=<path to pglite's dist/index.js> uses a copy installed elsewhere.)
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { fileURLToPath, pathToFileURL } from "node:url";

import { bookingToDbRow } from "../../src/services/bookingMapping.js";

const { PGlite } = await import(
  process.env.PGLITE_MODULE ? pathToFileURL(process.env.PGLITE_MODULE).href : "@electric-sql/pglite"
);

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (relative) => fs.readFileSync(path.join(repo, relative), "utf8").replaceAll("\r", "");
const pg = new PGlite();
let checks = 0;
const check = (condition, message) => {
  assert.ok(condition, message);
  checks += 1;
  console.log("  ok -", message);
};
const refused = async (sql, params, code, message) => {
  try {
    await pg.query(sql, params);
  } catch (error) {
    assert.equal(error.code, code, `${message}: ${error.message}`);
    checks += 1;
    console.log("  ok -", message);
    return;
  }
  assert.fail(`${message}: expected error ${code}`);
};

// Supabase stand-ins: auth.uid() from a setting, and the API roles.
await pg.exec(`
  create schema if not exists auth;
  create or replace function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('test.uid', true), '')::uuid
  $$;
  create role anon;
  create role authenticated;
  grant usage on schema auth to anon, authenticated;
  create table public.staff_profiles (
    user_id uuid primary key, email text, full_name text, role text, is_active boolean default true
  );
`);

// The real base setup blocks from SQL_SETUP.md.
const setup = read("src/docs/SQL_SETUP.md");
const block = (start) => setup.match(new RegExp("```sql\\n(" + start + "[\\s\\S]*?)```"))[1];
await pg.exec(block("create extension if not exists pgcrypto;").replace("create extension if not exists pgcrypto;", ""));
await pg.exec(block("create table if not exists public\\.bookings").replace("encode(gen_random_bytes(16), 'hex')", "md5(random()::text)"));
await pg.exec(block("create or replace function public\\.set_updated_at\\(\\)"));
await pg.exec(block("drop trigger if exists set_bookings_updated_at"));
for (const name of ["current_staff_role", "is_active_staff", "can_manage_bookings", "is_staff_admin"]) {
  await pg.exec(block("create or replace function public\\." + name + "\\(\\)"));
}
// Bookings access as SQL_SETUP.md Script 06 sets it.
await pg.exec(`
  alter table public.bookings enable row level security;
  grant select, insert, update, delete on public.bookings to authenticated;
  create policy "read" on public.bookings for select to authenticated using (public.is_active_staff());
  create policy "insert" on public.bookings for insert to authenticated with check (public.can_manage_bookings());
  create policy "update" on public.bookings for update to authenticated using (public.can_manage_bookings()) with check (public.can_manage_bookings());
  create policy "delete" on public.bookings for delete to authenticated using (public.is_staff_admin());
`);

const ids = {
  nobody: "00000000-0000-4000-8000-000000000001",
  viewer: "00000000-0000-4000-8000-000000000002",
  staff: "00000000-0000-4000-8000-000000000003",
};
await pg.query("insert into public.staff_profiles (user_id, role) values ($1, 'viewer'), ($2, 'staff')", [ids.viewer, ids.staff]);
const as = async (who) => {
  await pg.exec("reset role");
  await pg.exec(`set test.uid = '${ids[who] || ""}'`);
  await pg.exec(`set role ${who === "anon" ? "anon" : "authenticated"}`);
};

const migration = read("supabase/migrations/20261204000100_booking_drafts.sql").replace("notify pgrst, 'reload schema';", "");
await pg.exec(migration);
await pg.exec(migration);
check(true, "the migration applies twice");

// 1. Access --------------------------------------------------------------------

await as("staff");
const empty = { organizationName: "Fictional Partial Group", startDate: "", endDate: "", email: "", hostName: "" };
await pg.query("insert into public.booking_drafts (id, form) values ('d1', $1)", [JSON.stringify(empty)]);
const { rows: [draft] } = await pg.query("select * from public.booking_drafts where id = 'd1'");
check(draft.form.endDate === "" && draft.form.email === "", "staff save a draft with empty values kept empty");
const { rows: [{ count: bookingCount }] } = await pg.query("select count(*)::int as count from public.bookings");
check(bookingCount === 0, "saving a draft adds no booking (no portal link, nothing for calendars, reports or emails)");

await as("anon");
await refused("select * from public.booking_drafts", [], "42501", "guests (anon) can't read drafts");
await refused("select public.complete_booking_draft('d1', now(), '{}'::jsonb)", [], "42501", "or complete one");

await as("nobody");
const { rows: hidden } = await pg.query("select * from public.booking_drafts");
check(hidden.length === 0, "a signed-in account with no staff profile sees no drafts");

await as("viewer");
const { rows: viewerRows } = await pg.query("select id from public.booking_drafts");
check(viewerRows.length === 1, "viewers can read drafts");
await refused("insert into public.booking_drafts (id, form) values ('v1', '{}')", [], "42501", "viewers can't add drafts");
const { rows: viewerUpdate } = await pg.query("update public.booking_drafts set form = '{}' where id = 'd1' returning id");
check(viewerUpdate.length === 0, "viewers can't edit drafts");
const { rows: viewerDelete } = await pg.query("delete from public.booking_drafts where id = 'd1' returning id");
check(viewerDelete.length === 0, "viewers can't delete drafts");
await refused(
  "select public.complete_booking_draft('d1', $1, '{}'::jsonb)",
  [draft.updated_at],
  "42501",
  "viewers can't complete drafts"
);

// 2. Saving again: the version moves, so a stale editor can't overwrite --------

await as("staff");
const { rows: [saved] } = await pg.query(
  "update public.booking_drafts set form = $1 where id = 'd1' and updated_at = $2 returning updated_at",
  [JSON.stringify({ ...empty, contactName: "Sam" }), draft.updated_at]
);
check(saved && saved.updated_at > draft.updated_at, "a save moves updated_at forward");
const { rows: stale } = await pg.query(
  "update public.booking_drafts set form = '{}' where id = 'd1' and updated_at = $1 returning id",
  [draft.updated_at]
);
check(stale.length === 0, "a save from the version before is refused (no overwrite)");

// 3. Completing --------------------------------------------------------------

const booking = bookingToDbRow({
  id: "ignored-client-id",
  sourceType: "Staff Booking",
  detectedImportType: "Staff Booking",
  organizationName: "Fictional Partial Group",
  contactName: "Sam",
  startDate: "2027-06-04",
  endDate: "2027-06-06",
  attendeeCount: "40",
  retreatType: "Church",
  status: "Confirmed",
  programLogisticsAssignments: [{ role: "Host", staffName: "Alex" }],
  rentalFormDetails: { organizationName: "Fictional Partial Group", startDate: "2027-06-04" },
});
const current = (await pg.query("select updated_at from public.booking_drafts where id = 'd1'")).rows[0].updated_at;

await refused(
  "select public.complete_booking_draft('d1', $1, $2::jsonb)",
  [draft.updated_at, JSON.stringify(booking)],
  "40001",
  "completing from an outdated version is refused"
);
check((await pg.query("select 1 from public.booking_drafts where id = 'd1'")).rows.length === 1, "and the draft is kept");

const { rows: [{ result }] } = await pg.query(
  "select public.complete_booking_draft('d1', $1, $2::jsonb) as result",
  [current, JSON.stringify({ ...booking, portal_token: "client-chosen", created_at: "2000-01-01T00:00:00Z" })]
);
check(result.id === "d1", "the booking keeps the draft's id");
check(/^[0-9a-f]{32}$/.test(result.portal_token) && result.portal_token !== "client-chosen", "the database issues the booking's own portal link");
check(!result.created_at.startsWith("2000"), "and its creation time");
check(result.start_date === "2027-06-04" && result.status === "Confirmed", "the form's values are saved as the booking");
check(result.program_logistics_assignments[0].staffName === "Alex", "jsonb columns (assignments) come through");
check((await pg.query("select 1 from public.booking_drafts where id = 'd1'")).rows.length === 0, "the draft is gone in the same transaction");

await refused(
  "select public.complete_booking_draft('d1', $1, $2::jsonb)",
  [current, JSON.stringify(booking)],
  "P0002",
  "completing again (double click, lost response) is refused: still one booking"
);
check((await pg.query("select count(*)::int as n from public.bookings")).rows[0].n === 1, "exactly one booking exists");

// A booking already holds the id: nothing changes, the draft survives (rollback).
await pg.query("insert into public.booking_drafts (id, form) values ('d2', '{}')");
const { rows: [{ updated_at: d2Version }] } = await pg.query("select updated_at from public.booking_drafts where id = 'd2'");
await pg.exec("reset role");
await pg.query("insert into public.bookings (id, organization_name) values ('d2', 'Fictional Existing Booking')");
await as("staff");
await refused(
  "select public.complete_booking_draft('d2', $1, $2::jsonb)",
  [d2Version, JSON.stringify(booking)],
  "23505",
  "a booking that already has the id is never duplicated"
);
check((await pg.query("select 1 from public.booking_drafts where id = 'd2'")).rows.length === 1, "and the draft is put back by the rollback");
check(
  (await pg.query("select organization_name from public.bookings where id = 'd2'")).rows[0].organization_name === "Fictional Existing Booking",
  "and the existing booking is untouched"
);

// 4. A completed draft never comes back (backup restore) -----------------------

const { rows: revived } = await pg.query("insert into public.booking_drafts (id, form) values ('d1', '{}') on conflict (id) do nothing returning id");
check(revived.length === 0, "re-adding a draft that is now a booking (a restored backup) is skipped");

// 5. Deleting ------------------------------------------------------------------

const { rows: deleted } = await pg.query("delete from public.booking_drafts where id = 'd2' and updated_at = $1 returning id", [d2Version]);
check(deleted.length === 1, "staff can delete a draft (bookings stay admin-only)");

await pg.exec("reset role");
console.log(`\n${checks} checks passed.`);

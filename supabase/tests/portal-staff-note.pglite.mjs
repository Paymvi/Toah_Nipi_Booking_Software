// Staff note migration against an in-process Postgres (PGlite), fictional rows only.
//
//   npm install --no-save @electric-sql/pglite
//   node supabase/tests/portal-staff-note.pglite.mjs
//
// (PGLITE_MODULE=<path to pglite's dist/index.js> uses a copy installed elsewhere.)
import fs from "node:fs";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

const { PGlite } = await import(
  process.env.PGLITE_MODULE ? pathToFileURL(process.env.PGLITE_MODULE).href : "@electric-sql/pglite"
);
const read = (name) => fs.readFileSync(new URL(`../migrations/${name}`, import.meta.url), "utf8").replaceAll("\r", "");
const pg = new PGlite();
const token = "a".repeat(32);
const record = async () => (await pg.query("select public.get_portal_record($1) as v", [token])).rows[0].v;

await pg.exec(`
  create table public.bookings (id text primary key, portal_token text, status text, date_of_cancellation text, raw_data jsonb,
    start_date date, end_date date, attendee_count text, organization_name text, contact_name text, email text, updated_at timestamptz);
  create table public.portal_checklist_items (id bigint primary key, booking_id text, item_id text, title text, description text, status text,
    required boolean, last_changed_at timestamptz, due_date date, helper_text text, uploaded_file_name text, guest_action text,
    sign_document_id bigint, sort_order int, created_at timestamptz);
  create table public.portal_documents (id bigint, booking_id text, item_id text, title text, document_type text, file_name text, status text,
    last_changed_at timestamptz, updated_at timestamptz, note text, uploaded_by_guest boolean, created_at timestamptz);
  create table public.portal_signatures (id bigint, booking_id text, checklist_item_id bigint, signed_at timestamptz, signer_name text,
    document_title text, item_title text);
  create function public.portal_signing_enabled_for(text) returns boolean language sql as $$ select false $$;
`);
const before = read("20261120000100_portal_cancelled_and_private_status.sql");
const migration = read("20261217000200_portal_staff_note.sql");
await assert.rejects(pg.exec(migration), /Run 20261120000100/);
await pg.exec(before.match(/create or replace function public\.portal_booking_is_cancelled[\s\S]*?\n\$\$;/)[0]);
await pg.exec(before.match(/create or replace function public\.get_portal_record[\s\S]*?\n\$\$;/)[0]);
await assert.rejects(pg.exec(migration), /Run 20261028000300/);

await pg.exec(`
  alter table public.portal_checklist_items add column staff_review_note text;
  insert into public.bookings values ('A', '${token}', 'Confirmed', '', '{}', '2027-01-01', '2027-01-03', '40', 'Fictional Group', 'C', 'c@example.test', now());
  insert into public.portal_checklist_items (id, booking_id, item_id, title, status, required, guest_action, sort_order, staff_review_note) values
    (1, 'A', 'sent-back', 'T1', 'waitingOnGuest', true, 'mark_ready', 1, 'Please count the bunks too.'),
    (2, 'A', 'no-note', 'T2', 'waitingOnGuest', true, 'mark_ready', 2, null),
    (3, 'A', 'review', 'T3', 'needsReview', true, 'mark_ready', 3, 'old note'),
    (4, 'A', 'done', 'T4', 'completed', true, 'mark_ready', 4, 'old note');
`);
const old = await record();
await pg.exec(migration);
await pg.exec(migration);

const now = await record();
assert.deepEqual(now.checklistItems.map((item) => item.staffNote), ["Please count the bunks too.", "", "", ""]);
now.checklistItems.forEach((item) => delete item.staffNote);
assert.deepEqual(now, old, "nothing else in the portal record changed");

await pg.exec("update public.bookings set status = 'Cancelled'");
assert.deepEqual((await record()).checklistItems, [], "a cancelled booking shows no tasks or notes");
console.log("staff note: all checks passed");

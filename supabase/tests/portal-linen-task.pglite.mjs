// Linen set list and housing list task migrations against an in-process Postgres (PGlite), fictional rows only.
//
//   npm install --no-save @electric-sql/pglite
//   node supabase/tests/portal-linen-task.pglite.mjs
//
// (PGLITE_MODULE=<path to pglite's dist/index.js> uses a copy installed elsewhere.)
import fs from "node:fs";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

const { PGlite } = await import(
  process.env.PGLITE_MODULE ? pathToFileURL(process.env.PGLITE_MODULE).href : "@electric-sql/pglite"
);
const read = (name) => fs.readFileSync(new URL(`../migrations/${name}`, import.meta.url), "utf8");
const pg = new PGlite();
const call = async (sql, ...params) => (await pg.query(`select ${sql} as v`, params)).rows[0].v;

await pg.exec(`
  create table public.bookings (id text primary key, portal_token text, status text, date_of_cancellation text,
    raw_data jsonb, attendee_count int, food_allergies text, linen_sets text,
    buildings_rooms text, room_name text);
  create table public.portal_checklist_items (booking_id text, item_id text, guest_action text, status text,
    response_text text, last_changed_at timestamptz, updated_at timestamptz, unique (booking_id, item_id));
  create function public.get_portal_record(p_portal_token text) returns jsonb language sql as $$ select '{"ok":true}'::jsonb $$;
`);
const migration = read("20261217000100_portal_linen_task.sql");
await assert.rejects(pg.exec(migration), /Run 20261120000100/);

const cancelledRule = read("20261120000100_portal_cancelled_and_private_status.sql")
  .match(/create or replace function public\.portal_booking_is_cancelled[\s\S]*?\n\$\$;/)[0];
await pg.exec(cancelledRule);
await pg.exec(migration);
await pg.exec(migration);

const [a, b, c] = ["a", "b", "c"].map((letter) => letter.repeat(32));
await pg.exec(`
  insert into public.bookings values
    ('A', '${a}', 'Confirmed', '', '{}', 40, 'Nuts', 'All - 40 full set(s)'),
    ('B', '${b}', 'Confirmed', '', '{}', 10, '', 'staff wording'),
    ('C', '${c}', 'Cancelled', '', '{}', 10, '', 'No');
  insert into public.portal_checklist_items (booking_id, item_id, guest_action, status) values
    ('A', 'linen-set-list', 'mark_ready', 'notStarted'), ('A', 'guest-count', 'mark_ready', 'notStarted'),
    ('A', 'contract', 'upload_file', 'notStarted'), ('C', 'linen-set-list', 'mark_ready', 'notStarted');
`);
const reference = (token) => call("public.portal_get_booking_reference($1)", token);
const submit = (token, item, text) => call("public.portal_submit_checklist_item_response($1, $2, $3)", token, item, text);
const saved = (token, item) => call("public.portal_get_checklist_item_response($1, $2)", token, item);

assert.deepEqual(await reference(a), { guestCount: "40", foodAllergies: "Nuts", linenSets: "All - 40 full set(s)" });
assert.equal((await reference(b)).linenSets, "", "no linen text until the task is assigned");
assert.equal((await reference(c)).linenSets, "", "nothing for a cancelled booking");

assert.ok(await submit(a, "linen-set-list", " 38 sets "));
assert.equal(await saved(a, "linen-set-list"), "38 sets");
assert.equal(await call("(select status from public.portal_checklist_items where booking_id = 'A' and item_id = 'linen-set-list')"), "needsReview");
assert.ok(await submit(a, "guest-count", "40"), "guest count still works");
assert.equal(await submit(a, "contract", "x"), null, "other tasks still refused");
assert.equal(await submit(b, "linen-set-list", "x"), null);
assert.equal(await submit(c, "linen-set-list", "x"), null);
await pg.exec("update public.portal_checklist_items set status = 'completed'");
assert.equal(await submit(a, "linen-set-list", "changed"), null, "approved answers are locked");

/* ---------- Housing list ---------- */

const housing = read("20261217000300_portal_housing_task.sql");
await pg.exec(housing);
await pg.exec(housing);
const rooms = "Bethel: Upper Floor - Room 1: 3, Room 2: 4 / Middle Floor - Room 3: 2; Camping: Tent: 2, RV: 1";
const cases = [
  ["summary", rooms, rooms, {}, rooms],
  ["hand-set room name", "Bethel", "Quiet side", {}, "Bethel; Quiet side"],
  ["room name only", "", "Guest House", {}, "Guest House"],
  ["counts only", "", "Unassigned", { lodgingBethel: "20", lodgingDothan: 0, lodgingCamping: 4 }, "Bethel: 20; Camping: 4"],
  ["nothing saved", null, null, null, ""],
];
for (const [index, [name, buildings, room, details, expected]] of cases.entries()) {
  const token = `housing-${index}-`.padEnd(32, "x");
  await pg.query("insert into public.bookings (id, portal_token, status, raw_data, buildings_rooms, room_name) values ($1, $2, 'Confirmed', $3, $4, $5)",
    [name, token, JSON.stringify({ rentalFormDetails: details }), buildings, room]);
  assert.equal((await reference(token)).housing, "", `${name}: hidden until the task is assigned`);
  await pg.query("insert into public.portal_checklist_items (booking_id, item_id, guest_action, status) values ($1, 'housing-list', 'mark_ready', 'notStarted')", [name]);
  assert.equal((await reference(token)).housing, expected, name);
  assert.ok(await submit(token, "housing-list", "Looks right"));
  assert.equal(await saved(token, "housing-list"), "Looks right");
}
assert.equal((await reference(a)).linenSets, "All - 40 full set(s)", "linens still work");
assert.equal((await reference(c)).housing, "", "nothing for a cancelled booking");
console.log("linen and housing tasks: all checks passed");

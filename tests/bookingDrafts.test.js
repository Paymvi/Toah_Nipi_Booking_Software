import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";

import {
  completeDraftWithClient,
  deleteDraftWithClient,
  fetchDraftsWithClient,
  saveDraftWithClient,
} from "../src/services/bookingDrafts.js";
import { fetchBackupSections, restoreDraftRows, restoreSupportingSections } from "../src/services/backupData.js";
import {
  createBackupEnvelope,
  validateBackupShape,
  verifyBackupIntegrity,
} from "../src/utils/backupFormat.js";
import {
  filterDraftSummaries,
  getDraftSummary,
  getMissingBookingFields,
  REQUIRED_BOOKING_FIELDS,
} from "../src/utils/bookingDraft.js";

const sha = async (text) => createHash("sha256").update(text).digest("hex");

/*
  In-memory booking_drafts + bookings, applying filters the way PostgREST
  does: updates and deletes touch only rows matching every filter, the
  update trigger moves updated_at, and an insert whose id is already a
  booking is skipped (booking_drafts_skip_completed).
  complete_booking_draft is emulated with the same rules as the SQL.
*/
function createFakeClient({ drafts = [], bookings = [] } = {}) {
  const tables = {
    booking_drafts: new Map(drafts.map((row) => [row.id, { ...row }])),
    bookings: new Map(bookings.map((row) => [row.id, { ...row }])),
  };
  let clock = 0;
  const now = () => `2026-12-04T12:00:00.${String(++clock).padStart(6, "0")}+00:00`;
  const rpcCalls = [];

  function from(table) {
    const rows = tables[table];
    assert.ok(rows, `unexpected table ${table}`);
    const filters = [];
    let operation = "select";
    let payload = null;
    let upsertOptions = null;
    let window = null;
    const matches = (row) => filters.every(([column, value]) => String(row[column]) === String(value));

    const builder = {
      insert(row) { operation = "insert"; payload = row; return builder; },
      upsert(row, options) { operation = "upsert"; payload = row; upsertOptions = options; return builder; },
      update(changes) { operation = "update"; payload = changes; return builder; },
      delete() { operation = "delete"; return builder; },
      select() { return builder; },
      eq(column, value) { filters.push([column, value]); return builder; },
      order() { return builder; },
      limit() { return builder; },
      range(first, last) { window = [first, last + 1]; return builder; },
      then(resolve, reject) {
        try { resolve(execute()); } catch (error) { reject(error); }
      },
    };

    function insertOne(row) {
      if (rows.has(row.id)) {
        if (upsertOptions?.ignoreDuplicates) return null;
        throw Object.assign(new Error("duplicate key"), { code: "23505" });
      }
      if (table === "booking_drafts" && tables.bookings.has(row.id)) return null;
      const stored = { ...row, created_at: now(), updated_at: now() };
      rows.set(row.id, stored);
      return { ...stored };
    }

    function execute() {
      try {
        if (operation === "insert" || operation === "upsert") {
          const inserted = [payload].flat().map(insertOne).filter(Boolean);
          return { data: inserted, error: null };
        }
      } catch (error) {
        return { data: null, error: { code: error.code, message: error.message } };
      }
      if (operation === "update") {
        const updated = [];
        rows.forEach((row, id) => {
          if (!matches(row)) return;
          const stored = { ...row, ...payload, id, updated_at: now() };
          rows.set(id, stored);
          updated.push({ ...stored });
        });
        return { data: updated, error: null };
      }
      if (operation === "delete") {
        const deleted = [...rows.values()].filter(matches);
        deleted.forEach((row) => rows.delete(row.id));
        return { data: deleted.map((row) => ({ id: row.id })), error: null };
      }
      const found = [...rows.values()].filter(matches).map((row) => ({ ...row }));
      return { data: window ? found.slice(...window) : found, error: null };
    }

    return builder;
  }

  async function rpc(name, args) {
    rpcCalls.push({ name, args });
    if (name !== "complete_booking_draft") return { data: null, error: { code: "PGRST202", message: "no function" } };
    const draft = tables.booking_drafts.get(args.p_draft_id);
    if (!draft) return { data: null, error: { code: "P0002", message: "This draft no longer exists." } };
    if (draft.updated_at !== args.p_updated_at) {
      return { data: null, error: { code: "40001", message: "Someone else saved this draft after you opened it." } };
    }
    if (tables.bookings.has(args.p_draft_id)) {
      return { data: null, error: { code: "23505", message: "duplicate key" } };
    }
    tables.booking_drafts.delete(args.p_draft_id);
    const row = { ...args.p_booking, id: args.p_draft_id, portal_token: "issued-by-db", created_at: now() };
    tables.bookings.set(row.id, row);
    return { data: row, error: null };
  }

  return { from, rpc, tables, rpcCalls };
}

const completeForm = {
  organizationName: "Fictional Fellowship",
  contactName: "Sam Example",
  retreatType: "Church",
  startDate: "2027-06-04",
  endDate: "2027-06-06",
  approxTotalGuests: "40",
};

/* ---------------- required fields and the list ---------------- */

test("missing fields: an almost empty draft lists every required field; a complete form lists none", () => {
  assert.deepEqual(
    getMissingBookingFields({ organizationName: "Only A Name" }).map((field) => field.key),
    ["contactName", "retreatType", "startDate", "endDate", "guestCount"]
  );
  assert.equal(getMissingBookingFields({}).length, REQUIRED_BOOKING_FIELDS.length);
  assert.deepEqual(getMissingBookingFields(completeForm), []);
  // Any one guest figure counts; whitespace does not.
  assert.deepEqual(getMissingBookingFields({ ...completeForm, approxTotalGuests: "", approxAdultGuests: "12" }), []);
  assert.deepEqual(
    getMissingBookingFields({ ...completeForm, organizationName: "   " }).map((field) => field.key),
    ["organizationName"]
  );
});

test("the form's validation uses the same required list (no second copy to drift)", () => {
  const source = fs.readFileSync(new URL("../src/pages/CreateBooking.jsx", import.meta.url), "utf8");
  assert.match(source, /getMissingBookingFields\(formData\)\.forEach/);
  assert.doesNotMatch(source, /errors\.push\("Guest count is required\."\)/);
});

test("draft summaries show progress and missing details, newest first, with search and filters", () => {
  const drafts = [
    { id: "d1", form: { organizationName: "Alpha Church", contactName: "Ann" }, updatedAt: "2026-12-01T10:00:00+00:00" },
    { id: "d2", form: completeForm, updatedAt: "2026-12-03T10:00:00+00:00" },
    { id: "d3", form: {}, updatedAt: "2026-12-02T10:00:00+00:00" },
  ];
  const summaries = drafts.map(getDraftSummary);
  assert.equal(summaries[0].completed, 2);
  assert.equal(summaries[0].total, 6);
  assert.equal(summaries[1].isReady, true);
  assert.equal(summaries[2].name, "");

  assert.deepEqual(filterDraftSummaries(summaries).map((summary) => summary.id), ["d2", "d3", "d1"]);
  assert.deepEqual(filterDraftSummaries(summaries, { filter: "ready" }).map((summary) => summary.id), ["d2"]);
  assert.deepEqual(filterDraftSummaries(summaries, { filter: "needs" }).map((summary) => summary.id), ["d3", "d1"]);
  assert.deepEqual(filterDraftSummaries(summaries, { query: "ann" }).map((summary) => summary.id), ["d1"]);
  assert.deepEqual(filterDraftSummaries(summaries, { query: "sam ex" }).map((summary) => summary.id), ["d2"]);
});

/* ---------------- saving, reopening, editing ---------------- */

test("an incomplete draft saves with empty values kept empty, and reopens as saved", async () => {
  const client = createFakeClient();
  const form = { organizationName: "Partial Group", startDate: "2027-05-01", endDate: "", email: "", hostName: "" };
  const saved = await saveDraftWithClient(client, { id: "d1", form });
  assert.equal(saved.id, "d1");
  assert.ok(saved.updatedAt);
  assert.deepEqual(client.tables.booking_drafts.get("d1").form, form, "nothing is filled with placeholders");
  assert.equal(client.tables.bookings.size, 0, "a draft never creates a booking");

  const [reopened] = await fetchDraftsWithClient(client);
  assert.deepEqual(reopened.form, form);
  assert.equal(reopened.updatedAt, saved.updatedAt);
});

test("saving a draft again updates the same record, many times, without duplicates", async () => {
  const client = createFakeClient();
  let version = await saveDraftWithClient(client, { id: "d1", form: { organizationName: "One" } });
  for (const name of ["Two", "Three", "Four"]) {
    version = await saveDraftWithClient(client, { id: "d1", form: { organizationName: name }, updatedAt: version.updatedAt });
  }
  assert.equal(client.tables.booking_drafts.size, 1);
  assert.equal(client.tables.booking_drafts.get("d1").form.organizationName, "Four");
});

test("two people editing one draft: the second save is refused and nothing is overwritten", async () => {
  const client = createFakeClient();
  const opened = await saveDraftWithClient(client, { id: "d1", form: { organizationName: "Original" } });
  await saveDraftWithClient(client, { id: "d1", form: { organizationName: "First editor" }, updatedAt: opened.updatedAt });
  await assert.rejects(
    saveDraftWithClient(client, { id: "d1", form: { organizationName: "Second editor" }, updatedAt: opened.updatedAt }),
    (error) => error.code === "BOOKING_CONFLICT"
  );
  assert.equal(client.tables.booking_drafts.get("d1").form.organizationName, "First editor");
});

test("saving a draft someone completed or deleted is refused, and never re-creates it", async () => {
  const client = createFakeClient();
  const opened = await saveDraftWithClient(client, { id: "d1", form: completeForm });
  await completeDraftWithClient(client, opened, { ...completeForm, sourceType: "Staff Booking" });

  await assert.rejects(
    saveDraftWithClient(client, { id: "d1", form: completeForm, updatedAt: opened.updatedAt }),
    (error) => error.code === "BOOKING_NOT_FOUND"
  );
  // A fresh insert under a completed booking's id (a lost-response retry) is skipped too.
  await assert.rejects(saveDraftWithClient(client, { id: "d1", form: completeForm }), (error) => error.code === "BOOKING_NOT_FOUND");
  assert.equal(client.tables.booking_drafts.size, 0);
});

/* ---------------- completing ---------------- */

test("completing a draft creates one booking under the draft's id and removes the draft", async () => {
  const client = createFakeClient();
  const opened = await saveDraftWithClient(client, { id: "draft-uuid", form: completeForm });
  const booking = await completeDraftWithClient(client, opened, {
    ...completeForm,
    id: "some-other-id",
    sourceType: "Staff Booking",
    status: "Confirmed",
  });

  assert.equal(booking.id, "draft-uuid", "the booking keeps the draft's id");
  assert.equal(booking.organizationName, "Fictional Fellowship");
  assert.equal(booking.status, "Confirmed");
  assert.equal(client.tables.bookings.size, 1);
  assert.equal(client.tables.booking_drafts.size, 0);

  const [{ args }] = client.rpcCalls;
  assert.equal(args.p_updated_at, opened.updatedAt);
  assert.equal(args.p_booking.id, "draft-uuid");
  assert.equal(args.p_booking.start_date, "2027-06-04");
  assert.equal("portal_token" in args.p_booking, false, "the database issues the portal link");
});

test("completing twice (double click or lost response) never makes a second booking", async () => {
  const client = createFakeClient();
  const opened = await saveDraftWithClient(client, { id: "d1", form: completeForm });
  await completeDraftWithClient(client, opened, completeForm);
  await assert.rejects(completeDraftWithClient(client, opened, completeForm), (error) => error.code === "BOOKING_NOT_FOUND");
  assert.equal(client.tables.bookings.size, 1);
});

test("completing a draft someone saved since is refused, and the draft stays", async () => {
  const client = createFakeClient();
  const opened = await saveDraftWithClient(client, { id: "d1", form: completeForm });
  await saveDraftWithClient(client, { id: "d1", form: { ...completeForm, notes: "newer" }, updatedAt: opened.updatedAt });
  await assert.rejects(completeDraftWithClient(client, opened, completeForm), (error) => error.code === "BOOKING_CONFLICT");
  assert.equal(client.tables.bookings.size, 0);
  assert.equal(client.tables.booking_drafts.get("d1").form.notes, "newer");
});

test("a booking that already holds the id is never duplicated or replaced", async () => {
  const client = createFakeClient({ bookings: [{ id: "d1", organization_name: "Existing", updated_at: "x" }] });
  client.tables.booking_drafts.set("d1", { id: "d1", form: completeForm, updated_at: "v1" });
  await assert.rejects(
    completeDraftWithClient(client, { id: "d1", updatedAt: "v1" }, completeForm),
    (error) => error.code === "BOOKING_CONFLICT"
  );
  assert.equal(client.tables.bookings.get("d1").organization_name, "Existing");
});

test("completing runs the form's normal validation and lodging checks first", () => {
  const source = fs.readFileSync(new URL("../src/pages/CreateBooking.jsx", import.meta.url), "utf8");
  const submit = source.slice(source.indexOf("const handleSubmit = async"), source.indexOf("return (\n    <main"));
  const order = ["validateRequiredBookingFields(formData)", "getLodgingSaveWarnings(bookingToSave, occupancyRecords)", "completeDraftWithClient("];
  const positions = order.map((needle) => submit.indexOf(needle));
  positions.forEach((position, index) => assert.ok(position > 0, `${order[index]} is in handleSubmit`));
  assert.deepEqual([...positions].sort((a, b) => a - b), positions, "validation, then lodging warnings, then completion");
  // Existing bookings are never turned into drafts.
  assert.match(source, /const canSaveDraft = !isEditMode && !initialInquiry;/);
});

/* ---------------- deleting ---------------- */

test("deleting removes only the version shown; a draft changed since is kept", async () => {
  const client = createFakeClient();
  const shown = await saveDraftWithClient(client, { id: "d1", form: { organizationName: "A" } });
  await saveDraftWithClient(client, { id: "d1", form: { organizationName: "B" }, updatedAt: shown.updatedAt });
  await assert.rejects(deleteDraftWithClient(client, shown), (error) => error.code === "BOOKING_CONFLICT");
  assert.equal(client.tables.booking_drafts.size, 1);

  const [latest] = await fetchDraftsWithClient(client);
  await deleteDraftWithClient(client, latest);
  assert.equal(client.tables.booking_drafts.size, 0);
});

test("a database without the drafts migration gives staff a clear message", async () => {
  const client = {
    from: () => ({
      select() { return this; }, order() { return this; }, limit() { return this; },
      then: (resolve) => resolve({ data: null, error: { code: "PGRST205", message: "relation not found" } }),
    }),
  };
  await assert.rejects(fetchDraftsWithClient(client), /20261204000100_booking_drafts\.sql/);
});

/* ---------------- backups ---------------- */

test("version 6 backups carry drafts, verify, and detect tampering in them", async () => {
  const backup = await createBackupEnvelope(
    { bookings: [{ id: "b1" }], bookingDrafts: [{ id: "d1", form: { organizationName: "Draft" }, updated_at: "v1" }] },
    { hash: sha }
  );
  assert.equal(backup.schemaVersion, 6);
  assert.equal(backup.summary.bookingDraftCount, 1);
  assert.deepEqual(validateBackupShape(backup).errors, []);
  assert.ok(!validateBackupShape(backup).warnings.some((warning) => /draft/i.test(warning)));
  assert.equal((await verifyBackupIntegrity(backup, sha)).ok, true);

  backup.payload.bookingDrafts[0].form.organizationName = "Edited";
  assert.equal((await verifyBackupIntegrity(backup, sha)).ok, false);
});

test("version 5 backups still verify, and say they hold no drafts instead of calling them missing", async () => {
  const payload = {
    bookings: [{ id: "b1" }], guestInquiries: [], portalChecklistItems: [], portalDocuments: [], portalSignatures: [],
    bookingChangeLog: [], organizations: [], organizationNameLinks: [], storageManifest: [],
  };
  const backup = {
    format: "toah-nipi-booking-backup",
    schemaVersion: 5,
    coverage: {
      sections: ["bookings", "guestInquiries", "portalChecklistItems", "portalDocuments", "portalSignatures",
        "bookingChangeLog", "organizations", "organizationNameLinks", "storageManifest"],
      sectionErrors: {},
    },
    integrity: { algorithm: "SHA-256", checksum: await sha(JSON.stringify(payload)) },
    payload,
  };
  assert.equal((await verifyBackupIntegrity(backup, sha)).ok, true);
  const { errors, warnings } = validateBackupShape(backup);
  assert.deepEqual(errors, []);
  assert.ok(!warnings.some((warning) => /made without/.test(warning)));
  assert.ok(warnings.some((warning) => /before draft bookings were backed up/.test(warning)));
});

test("backups read drafts; a database without the migration backs up an empty section, not an error", async () => {
  const client = createFakeClient({ drafts: [{ id: "d1", form: { organizationName: "Draft" }, updated_at: "v1" }] });
  client.rpc = async () => ({ data: { organizations: [], links: [] }, error: null });
  const passthrough = { from: (table) => (["booking_drafts"].includes(table) ? client.from(table) : emptyTable()) , rpc: client.rpc };
  const { sections, sectionErrors } = await fetchBackupSections({ client: passthrough, fetchBookings: async () => [] });
  assert.equal(sections.bookingDrafts.length, 1);
  assert.equal(sectionErrors.bookingDrafts, undefined);

  const missing = { from: (table) => (table === "booking_drafts" ? missingTable() : emptyTable()), rpc: client.rpc };
  const result = await fetchBackupSections({ client: missing, fetchBookings: async () => [] });
  assert.deepEqual(result.sections.bookingDrafts, []);
  assert.equal(result.sectionErrors.bookingDrafts, undefined);
});

function emptyTable() {
  const builder = {
    select: () => builder, order: () => builder, range: () => builder,
    then: (resolve) => resolve({ data: [], error: null }),
  };
  return builder;
}

function missingTable() {
  const builder = {
    select: () => builder, order: () => builder, range: () => builder,
    then: (resolve) => resolve({ data: null, error: { code: "42P01", message: "missing" } }),
  };
  return builder;
}

test("restoring drafts adds only missing ones, keeps newer live edits, and never revives a completed draft", async () => {
  const client = createFakeClient({
    drafts: [{ id: "live", form: { organizationName: "Edited since backup" }, updated_at: "v9" }],
    bookings: [{ id: "completed", organization_name: "Now a booking" }],
  });
  const rows = [
    { id: "live", form: { organizationName: "Old copy" }, updated_at: "v1" },
    { id: "gone", form: { organizationName: "Deleted since" }, updated_at: "v1" },
    { id: "completed", form: { organizationName: "Completed since" }, updated_at: "v1" },
  ];
  const result = await restoreDraftRows(rows, { client });
  assert.deepEqual(result, { inserted: 1, alreadyPresent: 2 });
  assert.equal(client.tables.booking_drafts.get("live").form.organizationName, "Edited since backup");
  assert.equal(client.tables.booking_drafts.get("gone").form.organizationName, "Deleted since");
  assert.equal(client.tables.booking_drafts.has("completed"), false);

  // Restoring the same file again adds nothing.
  assert.deepEqual(await restoreDraftRows(rows, { client }), { inserted: 0, alreadyPresent: 3 });
});

test("a full restore runs the drafts section and reports it separately", async () => {
  const client = createFakeClient();
  const emptyTables = ["guest_inquiries", "portal_documents", "portal_checklist_items"];
  const wrapped = {
    from: (table) => (emptyTables.includes(table) ? emptyTable() : client.from(table)),
    rpc: client.rpc,
  };
  const results = await restoreSupportingSections(
    { bookingDrafts: [{ id: "d1", form: { organizationName: "Draft" }, updated_at: "v1" }] },
    { client: wrapped }
  );
  assert.deepEqual(results.bookingDrafts, { inserted: 1, alreadyPresent: 0 });
});

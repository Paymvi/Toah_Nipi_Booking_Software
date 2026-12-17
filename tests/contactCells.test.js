import test from "node:test";
import assert from "node:assert/strict";

import {
  formatPhoneInput,
  getContactPhones,
  keepUneditedCell,
  splitContactCells,
  toSingleLine,
} from "../src/utils/contactCells.js";
import { buildImportedBookingSave, createImportedBookingFormState } from "../src/utils/importedBookingForm.js";
import { masterImportText } from "../src/utils/masterImport.js";
import { getContactEmails } from "../src/utils/portalEmail.js";
import { cleanExcelCellValue } from "../src/utils/spreadsheetUtils.js";

const names = (cell) => splitContactCells(cell).map((person) => person.contactName);

test("emails are found whatever separates or wraps them", () => {
  for (const cell of [
    "a@x.org/b@y.org", "a@x.org\nb@y.org", "A@x.org & b@y.org.", "Ann <a@x.org>, Bo (b@y.org)",
    "mailto:a@x.org | b@y.org", "Ann:a@x.org; Bo:b@y.org; a@x.org",
  ]) assert.deepEqual(getContactEmails(cell), ["a@x.org", "b@y.org"], cell);
  assert.deepEqual(getContactEmails("will call"), []);
});

test("phones are found with labels, extensions and country codes", () => {
  assert.deepEqual(getContactPhones("(603) 555-0142 (c) / +1 603.555.0187 x12\n6035550142"), ["6035550142", "6035550187"]);
  assert.deepEqual(getContactPhones("555-0142"), []);
  assert.deepEqual(getContactPhones("60355501426035550187"), []);
});

test("cells that line up give one contact each", () => {
  const people = splitContactCells({
    contactName: "Ann Lee / Bo Kim", email: "a@x.org\nb@y.org", phone: "603-555-0142, 603-555-0187",
  });
  assert.deepEqual(people.map(({ contactName, email, phone }) => [contactName, email, phone]), [
    ["Ann Lee", "a@x.org", "603-555-0142"],
    ["Bo Kim", "b@y.org", "603-555-0187"],
  ]);
  assert.deepEqual(names({ contactName: "Ann Lee, Bo Kim", email: "a@x.org b@y.org" }), ["Ann Lee", "Bo Kim"]);
  assert.deepEqual(names({ contactName: "Ann and Bo", phone: "603-555-0142 603-555-0187" }), ["Ann", "Bo"]);
});

test("cells that do not line up stay one contact and are not matched by a guess", () => {
  const cell = { contactName: "Ann Lee & Bo Kim", email: "a@x.org; b@y.org", phone: "603-555-0142" };
  const [person, ...others] = splitContactCells(cell);
  assert.equal(others.length, 0);
  assert.equal(person.email, cell.email);
  assert.equal(person.emails, null);
});

test("one person keeps every address and number", () => {
  for (const contactName of ["Lee, Ann", "Ann Lee, Pastor", "Ann Lee"]) {
    const [person, ...others] = splitContactCells({ contactName, email: "a@x.org, a2@x.org", phone: "" });
    assert.equal(others.length, 0);
    assert.equal(person.contactName, contactName);
    assert.deepEqual(person.emails, ["a@x.org", "a2@x.org"]);
  }
});

test("typing formats one number and never cuts off a second", () => {
  assert.equal(formatPhoneInput("6035550142"), "603-555-0142");
  assert.equal(formatPhoneInput("+1 (603) 555-0142"), "603-555-0142");
  assert.equal(formatPhoneInput("603-555-0142\n603-555-0187"), "603-555-0142; 603-555-0187");
  assert.equal(formatPhoneInput("603-555-0142 (cell)"), "603-555-0142 (cell)");
});

test("saving an imported booking leaves contact cells nobody edited as they were", () => {
  const booking = {
    id: "b1", sourceType: "Master 2026", contactName: "Ann Lee\nBo Kim",
    email: "a@x.org\nb@y.org", phone: "603-555-0142\n603-555-0187",
    rentalFormDetails: { secondaryContactPhone: "603-555-0111 / 603-555-0122" },
  };
  const form = createImportedBookingFormState(booking);
  assert.equal(form.contactName, "Ann Lee; Bo Kim");

  const saved = buildImportedBookingSave(booking, { ...form, notes: "x" });
  for (const field of ["contactName", "email", "phone"]) {
    assert.equal(saved[field], booking[field]);
    assert.equal(saved.rentalFormDetails.staffEditedFields[field], undefined);
  }
  assert.equal(saved.rentalFormDetails.secondaryContactPhone, "603-555-0111 / 603-555-0122");
  assert.equal(buildImportedBookingSave(booking, { ...form, contactName: "Cy" }).contactName, "Cy");
  assert.equal(keepUneditedCell(undefined, " "), "");
  assert.equal(toSingleLine(null), "");
});

test("a formatted Excel link cell reads as its text", () => {
  const cell = { text: { richText: [{ text: "a@x.org; " }, { text: "b@y.org" }] }, hyperlink: "mailto:a@x.org" };
  assert.equal(masterImportText(cell), "a@x.org; b@y.org");
  assert.equal(cleanExcelCellValue(cell), "a@x.org; b@y.org");
});

import test from "node:test";
import assert from "node:assert/strict";

import { buildFoodAllergiesText, getFilledAllergies, parseAllergyText } from "../src/utils/allergyText.js";

const empty = { allergies: [{ name: "", count: "" }], allergyNotes: "" };
const peanuts = { allergies: [{ name: "Peanut allergy", count: "2" }], allergyNotes: "" };
const gluten = { allergies: [{ name: "Gluten-free", count: "1" }], allergyNotes: "" };

test("a list edit keeps imported or typed Food Allergies text after the summary", () => {
  const before = { ...empty, foodAllergies: "2 nut, 1 GF" };
  assert.equal(buildFoodAllergiesText(before, peanuts), "2 - Peanut allergy; 2 nut, 1 GF");
});

test("later list edits replace the old summary instead of repeating it", () => {
  const before = { ...peanuts, foodAllergies: "2 - Peanut allergy; 2 nut, 1 GF" };
  assert.equal(buildFoodAllergiesText(before, gluten), "1 - Gluten-free; 2 nut, 1 GF");
});

test("text that was only the list summary is replaced, and empty rows are ignored", () => {
  const before = { ...peanuts, foodAllergies: "2 - Peanut allergy" };
  assert.equal(buildFoodAllergiesText(before, empty), "");
  assert.deepEqual(getFilledAllergies([{ name: " ", count: "3" }]), []);
});

test("pasted allergy text becomes rows, with shorthand matched and unknown text kept", () => {
  const rows = parseAllergyText("2 nut, 1 GF; peanuts x3\n2 - Peanut allergy and shellfish (2), Dietary needs");
  assert.deepEqual(
    rows.map(({ name, count, matched }) => [name, count, matched]),
    [
      ["Nut free", "2", true],
      ["Gluten free", "1", true],
      ["Peanut allergy", "3", true],
      ["Peanut allergy", "2", true],
      ["Shellfish allergy", "2", true],
      ["Dietary needs", "", false],
    ]
  );
  assert.deepEqual(parseAllergyText("  "), []);
});

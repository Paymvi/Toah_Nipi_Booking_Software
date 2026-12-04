import test from "node:test";
import assert from "node:assert/strict";

import { buildFoodAllergiesText, getFilledAllergies } from "../src/utils/allergyText.js";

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

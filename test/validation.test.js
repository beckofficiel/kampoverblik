import test from "node:test";
import assert from "node:assert/strict";
import { validateMatch } from "../src/index.js";

const keys = ["bus", "visitation1a", "visitation1b", "visitation2a", "visitation2b", "visitation3a", "visitation3b", "spotter", "entrance1", "entrance2", "b1a", "b1b", "albani1", "albani2"];
const valid = () => ({ opponent: "  OB  ", date: "2026-03-01", assignments: Object.fromEntries(keys.map((key) => [key, ""])) });

test("valid match preserves all positions and trims names", () => {
  const data = valid();
  data.assignments.bus = "  Anne  ";
  const result = validateMatch(data);
  assert.equal(result.opponent, "OB");
  assert.equal(result.assignments.bus, "Anne");
  assert.equal(Object.keys(result.assignments).length, 14);
});

test("invalid dates, opponents and incomplete assignments are rejected", () => {
  for (const date of ["2026-02-29", "2026-13-01", "not-a-date"]) assert.equal(validateMatch({ ...valid(), date }), null);
  assert.equal(validateMatch({ ...valid(), opponent: "   " }), null);
  const incomplete = valid();
  delete incomplete.assignments.spotter;
  assert.equal(validateMatch(incomplete), null);
  const oversized = valid();
  oversized.assignments.b1a = "a".repeat(81);
  assert.equal(validateMatch(oversized), null);
});

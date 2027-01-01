import { test } from "node:test";
import assert from "node:assert/strict";
import { checkCorrection } from "./rules";

const today = "2026-12-31";
const valid = { date: "2026-12-29", checkIn: "09:00", checkOut: "18:00", reason: "Forgot" };
const check = (change: object) => checkCorrection({ ...valid, ...change }, today);

test("accepts a full request", () => assert.equal(check({}), null));
test("accepts only a check-out", () => assert.equal(check({ checkIn: undefined }), null));
test("rejects today and future dates", () => {
  assert.match(check({ date: today })!, /already ended/);
  assert.match(check({ date: "2027-01-04" })!, /already ended/);
});
test("rejects an impossible date", () => assert.match(check({ date: "2026-11-31" })!, /valid date/));
test("rejects a weekend", () => assert.match(check({ date: "2026-12-26" })!, /weekend/));
test("needs at least one time", () =>
  assert.match(check({ checkIn: undefined, checkOut: undefined })!, /check-in time/));
test("rejects a bad time", () => assert.match(check({ checkIn: "25:00" })!, /24-hour/));
test("rejects check-out before or equal to check-in", () => {
  assert.match(check({ checkOut: "08:00" })!, /after check-in/);
  assert.match(check({ checkOut: "09:00" })!, /after check-in/);
});
test("rejects a blank reason", () => assert.match(check({ reason: "  " })!, /reason/));
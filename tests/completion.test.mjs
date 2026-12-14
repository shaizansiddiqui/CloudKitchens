import assert from "node:assert/strict";
import test from "node:test";
import { completionBlocked } from "../app/bookings/completion.ts";

test("final handoffs stay blocked until the bill is paid", () => {
  assert.equal(completionBlocked("collected", 8000, false), true);
  assert.equal(completionBlocked("delivered", 8000, false), true);
  assert.equal(completionBlocked("collected", 8000, true), false);
  assert.equal(completionBlocked("delivered", 8000, true), false);
});

test("free bills and active handoffs are not blocked", () => {
  assert.equal(completionBlocked("collected", 0, false), false);
  assert.equal(completionBlocked("ready", 8000, false), false);
  assert.equal(completionBlocked("arrived", 8000, false), false);
});

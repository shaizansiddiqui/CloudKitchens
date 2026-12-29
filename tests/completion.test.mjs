import assert from "node:assert/strict";
import test from "node:test";
import { completionBlocked } from "../app/bookings/completion.ts";

const paid = { amount: 8000, duplicate: false, refund_status: null };

for (const status of ["collected", "delivered"]) {
  test(status + " requires matching totals and a settled receipt for paid meals", () => {
    assert.equal(completionBlocked(status, 8000, 8000, paid), false);
    assert.equal(completionBlocked(status, 8000, 8000), true);
    assert.equal(completionBlocked(status, 8000, undefined, paid), true);
    assert.equal(completionBlocked(status, 8000, 0, paid), true);
    assert.equal(completionBlocked(status, 8000, 8000, { ...paid, amount: 7999 }), true);
    assert.equal(completionBlocked(status, 8000, 8000, { ...paid, duplicate: true }), true);
    for (const refund_status of ["pending", "processed", "failed"]) {
      assert.equal(completionBlocked(status, 8000, 8000, { ...paid, refund_status }), true);
    }
    assert.equal(completionBlocked(status, 0, 0), false);
  });
}

test("active handoffs do not require prior payment", () => {
  assert.equal(completionBlocked("ready", 8000, 8000), false);
  assert.equal(completionBlocked("arrived", 8000, 8000), false);
});

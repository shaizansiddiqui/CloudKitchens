import assert from "node:assert/strict";
import test from "node:test";
import { preorderIssue } from "../app/cart/availability.ts";
import { cartQuantity } from "../app/cart/quantity.ts";
import { checkoutAmounts, checkoutPayments } from "../app/payments/amount.ts";

test("cart quantities must be complete integers from 1 to 20", () => {
  for (const value of [undefined, "", "0", "21", "-1", "2.5", "1e1", "01", "NaN"]) {
    assert.equal(cartQuantity(value), null);
  }
  for (let count = 1; count <= 20; count++) assert.equal(cartQuantity(String(count)), count);
});

test("two ₹80 meals use one configured charge or two legacy charges", () => {
  assert.equal(checkoutAmounts(8000, 2, { kind: "counter", fee: 0 }).total, 16000);
  assert.deepEqual(checkoutAmounts(8000, 2, { kind: "delivery", fee: 3000 }),
    { subtotal: 16000, fee: 3000, total: 19000 });
  assert.equal(checkoutAmounts(8000, 2, { kind: "legacy", fee: 500 }).total, 17000);
});

test("payment choices match the bill minimum and enabled methods", () => {
  assert.deepEqual(checkoutPayments(16000, false, false, false), []);
  assert.deepEqual(checkoutPayments(99, true, false, false), []);
  assert.deepEqual(checkoutPayments(0, true, true, true), []);
  assert.deepEqual(checkoutPayments(99, true, true, true), ["cash", "upi"]);
  assert.deepEqual(checkoutPayments(100, true, false, false), ["online_now", "online_later"]);
  assert.deepEqual(checkoutPayments(16000, false, true, false), ["cash"]);
});

test("availability includes opening time and excludes cutoff, pauses and insufficient stock", () => {
  const offer = {
    booking_opens_at: new Date(1000).toISOString(),
    booking_cutoff_at: new Date(2000).toISOString(),
    servings_remaining: 2, price_paise: 8000, total_paise: 8000,
  };
  assert.match(preorderIssue(offer, 1, 999, true), /opens later/);
  assert.equal(preorderIssue(offer, 2, 1000, true), null);
  assert.match(preorderIssue(offer, 1, 2000, true), /closed/);
  assert.match(preorderIssue({ ...offer, sales_paused: true }, 1, 1500, true), /paused/);
  assert.match(preorderIssue(offer, 3, 1500, true), /Fewer/);
  assert.match(preorderIssue(offer, 1, 1500, false), /paused/);
});

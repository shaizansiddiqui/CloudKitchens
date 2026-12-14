import assert from "node:assert/strict";
import test from "node:test";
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

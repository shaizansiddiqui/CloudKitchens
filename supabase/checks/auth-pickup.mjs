import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { login, request } from "./local-http.mjs";

const [student, staff, other] = await Promise.all(["student-a", "staff-dodhpur", "staff-sir-syed"].map(login));
const rpc = (name, actor, body) => request("/rest/v1/rpc/" + name, actor, body);
const publication = {
  target_meal: "00000000-0000-4000-8000-000000000301",
  service_day: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
  overrides: { capacity: 20, price_paise: 8000, fee_paise: 0 },
  save_as_defaults: false, allow_delivery: false,
};
assert.ok((await rpc("publish_approved_meal", other, publication)).error);
const published = await rpc("publish_approved_meal", staff, publication);
assert.ok(published.id, published.error);
const load = async () => (await request("/rest/v1/daily_offers?id=eq." + published.id, null))[0];
const offer = await load();
const { options: [option] } = await rpc("meal_fulfillment", null, { target_offer: offer.id });
const order = {
  target_offer: offer.id, retry_key: randomUUID(), pickup_name: "Synthetic student",
  expected_price: 8000, expected_fee: 0, expected_location: offer.pickup_location,
  expected_start: offer.pickup_starts_at, expected_end: offer.pickup_ends_at,
  expected_cutoff: offer.booking_cutoff_at, requested_quantity: 2,
  selected_kind: option.kind, selected_version: option.version, selected_fee: option.fee,
  selected_payment: "cash", saved_address: null, new_address: null, postal_code: null,
};
const book = body => rpc("request_fulfilled_booking", student, body);
assert.ok((await book({ ...order, expected_price: 7000 })).error);
assert.equal((await load()).servings_remaining, offer.servings_remaining);
const booking = await book(order);
assert.ok(booking.id, booking.error);
assert.deepEqual(await book(order), booking);
assert.equal((await load()).servings_remaining, offer.servings_remaining - 2);
const target = { target_booking: booking.id };
const bills = "/rest/v1/booking_bills?select=number,amount,item_name,kitchen_name&booking_id=eq." + booking.id;
assert.deepEqual(await request(bills, other), []);
const original = await request(bills, student);
assert.equal(original.length, 1);
assert.ok(original[0].number > 0);
assert.equal(original[0].amount, 16000);
assert.deepEqual(await request(bills, staff), original);
const change = (next_status, actor = staff) => rpc("transition_booking", actor, { ...target, next_status, transition_reason: next_status === "collected" ? order.pickup_name : null });
assert.ok((await change("confirmed", other)).error);
assert.ok((await change("confirmed")).id);
assert.ok((await change("ready")).id);
assert.ok((await change("collected")).error);
const cash = () => rpc("record_booking_cash", staff, { ...target, received: 16000 });
const receipts = await Promise.all([cash(), cash()]);
assert.equal(receipts.filter(result => result.ok).length, 1);
assert.equal(receipts.filter(result => result.error).length, 1);
assert.ok((await change("collected")).id);
assert.ok((await change("collected")).error);
const payments = "/rest/v1/booking_payments?select=amount,method,duplicate&booking_id=eq." + booking.id;
assert.deepEqual(await request(payments, other), []);
for (const actor of [student, staff]) {
  assert.deepEqual(await request(bills, actor), original);
  assert.deepEqual(await request(payments, actor), [{ amount: 16000, method: "cash", duplicate: false }]);
}
console.log("Publication, checkout, tenant isolation, cash and pickup passed.");
for (const actor of [student, staff, other]) {
  await request("/auth/v1/logout?scope=local", actor, {}, 204);
  await request("/auth/v1/token?grant_type=refresh_token", null, { refresh_token: actor.refresh_token }, 400);
}
console.log("Local logout revoked all three refresh tokens.");

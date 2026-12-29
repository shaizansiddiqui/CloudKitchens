import assert from "node:assert/strict";
import test from "node:test";
import { accountUrl, authDestination } from "../app/auth/destination.ts";

const id = "00000000-0000-4000-8000-000000000201";

test("sign-in preserves billing, fulfillment and meal destinations", () => {
  for (const path of ["/checkout", "/kitchen/meals", "/kitchen/meals/new",
    `/kitchen/meals/${id}/edit`, `/kitchen/fulfillment/${id}`, `/bookings/${id}/bill`,
    `/kitchen/bills?kitchen=${id}`, "/admin/meals"]) {
    const signIn = new URL(accountUrl("signin", path), "http://localhost");
    assert.equal(authDestination(signIn.searchParams.get("next")), path);
  }
});

test("unexpected URLs and extra billing parameters fall back safely", () => {
  for (const path of ["//external.invalid", "/kitchen/bills?kitchen=bad",
    `/kitchen/bills?kitchen=${id}&next=//external.invalid`, "/kitchen/meals/../admin",
    `/bookings/${id}/bill#other`, null]) {
    assert.equal(authDestination(path), "/bookings");
  }
});

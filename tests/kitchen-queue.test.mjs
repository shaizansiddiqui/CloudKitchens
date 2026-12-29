import assert from "node:assert/strict";
import test from "node:test";
import { newRequests, queueOrder, responseLabel, responseWindow } from "../app/kitchen/queue.ts";

const at = (time) => Date.parse(`2026-12-13T${time}Z`);
const booking = (id, status, deadline, pickup) => ({
  id, status, response_deadline_at: `2026-12-13T${deadline}Z`, pickup_starts_at: `2026-12-13T${pickup}Z`,
});

test("new requests sort before active orders and by earliest deadline", () => {
  const queue = [
    booking("ready", "ready", "13:00:00", "18:00:00"),
    booking("late-request", "requested", "12:05:00", "19:00:00"),
    booking("early-request", "requested", "12:10:00", "19:00:00"),
    booking("confirmed", "confirmed", "14:00:00", "17:00:00"),
  ];
  assert.deepEqual(queueOrder(queue).map(item => item.id), ["late-request", "early-request", "confirmed", "ready"]);
});

test("overdue requests stay first and ties are deterministic", () => {
  const queue = [
    booking("b", "requested", "11:50:00", "19:00:00"),
    booking("a", "requested", "11:50:00", "19:00:00"),
    booking("active", "requested", "12:30:00", "19:00:00"),
  ];
  assert.deepEqual(queueOrder(queue).map(item => item.id), ["a", "b", "active"]);
});

test("response windows round remaining and overdue minutes", () => {
  const now = at("12:00:00");
  assert.deepEqual(responseWindow(`2026-12-13T12:30:00Z`, now), { overdue: false, minutes: 30 });
  assert.deepEqual(responseWindow(`2026-12-13T11:50:00Z`, now), { overdue: true, minutes: 10 });
  assert.deepEqual(responseWindow(`2026-12-13T12:00:00Z`, now), { overdue: true, minutes: 0 });
  assert.match(responseLabel(`2026-12-13T12:00:00Z`, now), /deadline has passed/);
  assert.match(responseLabel(`2026-12-13T12:01:00Z`, now), /Respond within 1 min/);
  assert.match(responseLabel(`2026-12-14T08:00:00Z`, now), /Respond within 20 h/);
  assert.match(responseLabel(`2026-12-13T09:00:00Z`, now), /passed 3 h ago/);
});

test("queue alerts detect arrivals even when other requests leave between polls", () => {
  assert.deepEqual(newRequests(["a"], ["b"]), ["b"]);
  assert.deepEqual(newRequests(["a", "b", "c"], ["b", "d"]), ["d"]);
  assert.deepEqual(newRequests(["a", "b"], ["b", "a"]), []);
  assert.deepEqual(newRequests(["a"], []), []);
  assert.deepEqual(newRequests([], ["a", "b"]), ["a", "b"]);
});

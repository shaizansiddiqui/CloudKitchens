import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";

const api = "http://127.0.0.1:54321";
const database = "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const key = process.env.LOCAL_SUPABASE_KEY;
const offer = randomUUID();
const password = "CloudKitchens-demo-05";

function sql(statement) {
  return execFileSync("psql", [
    "--no-psqlrc", "--no-password", "--set", "ON_ERROR_STOP=1",
    "--tuples-only", "--no-align", "--quiet", database,
  ], { input: statement, encoding: "utf8" }).trim();
}

async function post(path, body, token) {
  const response = await fetch(`${api}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: key,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  assert.ok(response.ok, `${path} returned HTTP ${response.status}`);
  return response.json();
}

function stockAndHistory() {
  return JSON.parse(sql(`
    select json_build_object(
      'stock', offer.servings_remaining,
      'bookings', (select count(*) from public.bookings where offer_id = offer.id),
      'bills', (select count(*) from public.booking_bills bill
        join public.bookings b on b.id = bill.booking_id where b.offer_id = offer.id),
      'requested', count(history.id) filter (where history.status = 'requested'),
      'expired', count(history.id) filter (where history.status = 'expired')
    )
    from public.daily_offers offer
    left join public.bookings booking on booking.offer_id = offer.id
    left join public.booking_history history on history.booking_id = booking.id
    where offer.id = '${offer}'
    group by offer.id;
  `));
}

function successfulCronRuns() {
  return Number(sql(`
    select coalesce(max(run.runid), 0)
    from cron.job_run_details run join cron.job job on job.jobid = run.jobid
    where job.jobname = 'expire-booking-requests' and run.status = 'succeeded';
  `));
}

async function waitFor(condition, description) {
  const deadline = Date.now() + 150_000;
  while (Date.now() < deadline) {
    const result = condition();
    if (result) return result;
    await delay(2_000);
  }
  throw new Error(`Timed out waiting for ${description}.`);
}

async function main() {
  assert.ok(key, "Set LOCAL_SUPABASE_KEY to the publishable or anon key from local Supabase.");
  const sessions = await Promise.all(["student-a", "student-b"].map(name =>
    post("/auth/v1/token?grant_type=password", { email: `${name}@example.invalid`, password }),
  ));
  assert.notEqual(sessions[0].user.id, sessions[1].user.id);
  assert.equal(sql("select count(*) from cron.job where jobname = 'expire-booking-requests' and active"), "1");
  const settings = JSON.parse(sql("select row_to_json(settings) from public.marketplace_settings settings"));
  const lastRun = successfulCronRuns();

  try {
    const terms = JSON.parse(sql(`
      begin;
      update public.marketplace_settings set live_booking_enabled = true, response_minutes = 1;
      with dates as (
        select (now() at time zone 'Asia/Kolkata')::date + 14 as service_date
      ), fixture as (
        insert into public.daily_offers (
          id, kitchen_id, meal_id, service_date, pickup_starts_at, pickup_ends_at,
          booking_cutoff_at, pickup_location, price_paise, capacity, servings_remaining, status
        )
        select '${offer}', meal.kitchen_id, meal.id, dates.service_date,
          (dates.service_date + time '19:00') at time zone 'Asia/Kolkata',
          (dates.service_date + time '20:00') at time zone 'Asia/Kolkata',
          (dates.service_date + time '18:00') at time zone 'Asia/Kolkata',
          'Synthetic race fixture', 7500, 1, 1, 'published'
        from public.meals meal cross join dates where meal.id = '00000000-0000-4000-8000-000000000301'
        returning *
      )
      select json_build_object(
        'target_offer', id, 'expected_price', price_paise, 'expected_fee', fee_paise,
        'expected_location', pickup_location, 'expected_start', pickup_starts_at,
        'expected_end', pickup_ends_at, 'expected_cutoff', booking_cutoff_at
      ) from fixture;
      commit;
    `));

    const requests = sessions.map((session, index) => ({
      token: session.access_token,
      body: { ...terms, retry_key: randomUUID(), pickup_name: `Race student ${index + 1}` },
    }));
    const send = ({ body, token }) => post("/rest/v1/rpc/request_booking", body, token);
    const [first, second, repeatFirst, repeatSecond] = await Promise.all([...requests, ...requests].map(send));
    assert.deepEqual(first, repeatFirst);
    assert.deepEqual(second, repeatSecond);
    const result = [first, second];
    const winner = result.findIndex(row => row.id);
    assert.ok(winner >= 0, "One student must reserve the serving.");
    assert.deepEqual(result[1 - winner], { error: "Sold out." });
    const held = { stock: 0, bookings: 1, bills: 1, requested: 1, expired: 0 };
    assert.deepEqual(stockAndHistory(), held);
    assert.deepEqual(await send(requests[winner]), result[winner]);
    assert.deepEqual(stockAndHistory(), held);
    console.log("Race and retry passed. Waiting for the scheduled expiry.");

    const expiryRun = await waitFor(() => {
      const run = successfulCronRuns();
      return run > lastRun && stockAndHistory().expired === 1 ? run : null;
    }, "pg_cron to expire the request");
    const released = { stock: 1, bookings: 1, bills: 1, requested: 1, expired: 1 };
    assert.deepEqual(stockAndHistory(), released);
    assert.equal(sql(`select status from public.bookings where offer_id = '${offer}'`), "expired");
    await waitFor(() => successfulCronRuns() > expiryRun, "the next pg_cron run");
    assert.deepEqual(stockAndHistory(), released);
    console.log("Scheduled expiry restored exactly one serving, and the next run left the stock unchanged.");
  } finally {
    sql(`
      begin;
      select id from public.daily_offers where id = '${offer}' for update;
      delete from public.booking_history where booking_id in (
        select id from public.bookings where offer_id = '${offer}'
      );
      delete from public.booking_bills where booking_id in (
        select id from public.bookings where offer_id = '${offer}'
      );
      delete from public.bookings where offer_id = '${offer}';
      delete from public.daily_offers where id = '${offer}';
      update public.marketplace_settings set
        live_booking_enabled = ${settings.live_booking_enabled}, response_minutes = ${settings.response_minutes};
      commit;
    `);
  }
}

await main();

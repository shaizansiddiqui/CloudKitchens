# Homefin supervised pickup rehearsal

18 December 2026 · Working tree based on b50e9aa · Node 22 · Synthetic data only

## Decision

The local cash pickup paths passed. Production readiness remains unverified. Keep delivery, digital payments and simulated QR disabled for the supervised cash pilot. Do not count simulated receipts as revenue.

## Evidence

| Audit area | Local result |
| --- | --- |
| Identity and access | Email confirmation, resend, recovery, logout and staff/admin MFA passed in the local Auth checks. Redis 7 enforced all three account and IP budgets. An unavailable limiter blocked browser login. |
| Supply | At 390 × 844 in Chromium a synthetic applicant submitted a kitchen and an admin approved it. The owner saved a draft, reopened and submitted it. The admin approved it and the owner published it. Verify the actual pending card because the heading alone can load on a failed query. |
| Checkout and stock | Guest added two servings and signed in at checkout. Separate HTTP checks verified one ₹160 bill, stale terms, tenant isolation and one successful cash receipt. Earlier HTTP race verified one hold and one release across two expiry runs. |
| Pickup | Staff confirmed, marked ready, recorded cash, entered the pickup name and collected. The student saw collection. The history stores the actor, time and verification statement. Missing or incorrect names failed. This attests to a verbal check. Staff can already see the expected name. |
| Build | 17 SQL checks on a fresh seed, 15 Node tests, lint, type-check, webpack production build, standalone OpenNext bundle and local Wrangler preview passed. Health returned 25 successes at concurrency five with local p95 of 35 ms. This is a smoke test only. |
| Restore | PostgreSQL 17 custom archive of public, private, auth and storage schemas restored to a separate empty database. Both copies had 8 orders, 22 history entries, 8 bills, ₹320 received and 57 servings remaining. Payment and cross-kitchen access checks passed on the restored copy. |

## Repeat locally

Use separate loopback ports, a fresh local Supabase project ID and synthetic credentials. Never load linked project configuration or production environment files. Run the README SQL checks before browser tests. The seed access check expects exact fixture counts and fails after new offers are created. Run the race before converting either student into kitchen staff. Run MFA enforcement last or use a separate disposable stack.

Run the following rate check with a disposable container. Only run the stop command for a container started by this rehearsal.

```sh
docker run --rm -d --network none --name homefin-p0-rate-local redis:7-alpine redis-server --save '' --appendonly no
node tests/rate-limit-local.mjs
docker stop homefin-p0-rate-local
```

For browser rehearsal use separate contexts for student A, student B as the applicant, staff and admin. Check the seeded meal ending in 401. Use the sign-in form at checkout, view the same order as staff, and compare the student and kitchen printable receipts. Verify the queue warning after 35 seconds without new data and clear it with Refresh queue. Use a trusted local TLS adapter for Redis during the production-mode rehearsal. The local adapter and browser driver were temporary. No hosted Upstash traffic was used.

Build in an isolated copy with installed dependencies, not a symlink to a different application root. Use local public Supabase values and no deploy credentials.

```sh
HOMEFIN_CLOUDFLARE_BUILD=1 NEXT_PRIVATE_STANDALONE=true node_modules/.bin/next build --webpack
HOMEFIN_CLOUDFLARE_BUILD=1 node_modules/.bin/opennextjs-cloudflare build --skipNextBuild
node_modules/.bin/wrangler dev --local --ip 127.0.0.1 --port 57431
```

In a second terminal run `LOCAL_WORKER_PORT=57431 node tests/local-readiness.mjs`. The health endpoint checks database settings access. Check Auth, expiry cron, payment configuration and Redis independently.

## Recovery and release gates

- Database operator should restore to a new target first. In the disposable cluster use a template0 database, rename its empty public schema, create extensions.pgcrypto and uuid-ossp in extensions, and restore the custom archive with existing roles and ownership. Restoring as the restricted postgres role failed on Auth default privileges. Use the authorized local Supabase database administrator for the rehearsal. Compare counts, totals and scoped reads before considering a cutover. The archive excludes object bytes, external secrets, Redis and scheduler jobs. Verify these separately.
- Release owner should confirm independent preview and live project IDs, Auth callbacks, trusted IP handling, MFA enforcement, current backups, storage recovery and exactly one working expiry schedule. Set an address retention period and deletion procedure before enabling residential or delivery use. Removing a saved address does not remove order snapshots.
- Kitchen lead should assign an operator to keep the queue visible during open sales and a backup to respond on stale or offline warnings. Browser alerts do not cover a closed tab. Escalate mismatched pickup names and unresolved payments without marking collection.
- On a failed release, pause new orders, preserve existing holds and receipts, restore the last compatible worker, and reconcile bookings against the ledger before reopening. Keep the collection form and database check compatible. Never roll back live payments by overwriting the database with a stale snapshot.
- Assign named owners and test alert routing before launch. No live configuration, external monitoring, real devices, hosted preview, or production restoration was exercised.

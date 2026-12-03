# Marketplace operations

## Operating modes

| Setting | Behavior |
| --- | --- |
| Managed preorders | Default mode. The separate live-booking switch starts paused. Open it only after confirming published offers and pickup arrangements. |
| Directory browsing | Browse published offers and view admin-approved kitchen contact links. The database blocks new preorders. Existing bookings remain manageable. |
| Show published tiffin plans | Off by default. Kitchen staff create drafts and an admin publishes individual plans. Development seed enables listing a fictional plan. |

In **Admin → Pilot results**, select participating published offers and set the maximum number of orders for each pickup date in IST. Selected offers define kitchens, pickup points, windows and published prices. The database requires the same local window across every selected offer. The cap counts all bookings for the day, including cancellations and bookings created before the pilot was enabled. Kitchen confirmation remains required, and the live-booking switch still controls opening and pausing orders. The database serializes requests for the same pickup date and records settings changes in the admin audit log.

Change mode and plan visibility in **Admin → Partners and features**. Use **Admin → Live booking** to open or pause requests. Directory contact analytics deduplicate signed-in clicks by date, kitchen and contact method. Anonymous visitors can use contact links without tracking.

## Data and API

- A kitchen has many meals, staff memberships, offers and meal plans. Staff membership determines which kitchen records an operator can access. An application belongs to one Auth user and gains a kitchen on approval. Approval and membership creation happen in one transaction.
- A pickup offer joins a kitchen and a meal to a date, pickup window, cutoff, prices and capacity. A booking holds one offer and up to 20 servings. Its immutable unit price and fees, quantity, location and pickup window preserve the agreed terms.
- Bookings own status-history entries, support cases and at most one verified review. Owner-only profile, address and favourite records link to an Auth user. Favourites refer to the selected offer and remain removable after it ends.
- `request_booking_quantity` validates the quoted terms and reserves capacity while holding the offer lock. Its request key is unique per customer. `request_booking` remains available for one-serving clients. `transition_booking` checks participant permissions and valid transitions before writing history. Expiry and eligible cancellation release the reserved quantity.
- `review_partner_application` requires an admin and writes an audit event. `record_kitchen_contact` records eligible signed-in contact clicks.
- `GET /api/health` checks the web process. `GET /api/admin/pilot?start=YYYY-MM-DD&end=YYYY-MM-DD` requires an admin session and returns aggregate CSV. Dates select bookings by request time in IST and are inclusive. Kitchen acceptance is accepted divided by accepted, rejected or expired bookings. On-time pickup is collection inside the booked pickup window divided by collected bookings. The repeat rate uses customers who collected at least one booking in the range. Collected totals come from agreed prices. Cash receipt and settlement are outside these measures.

## Verification

Use the local reset and SQL commands in the README. The expansion checks exercise role isolation, approval, mode enforcement, quantity reservations, retry behavior, and expiry. Run the HTTP concurrency test only against a disposable local Supabase instance with the documented development key. Run `supabase/checks/pilot-controls.sql` against the seeded local database for admin permissions, offer eligibility, cross-offer caps, capacity rollback and retry behavior. Run `node --test tests/payments.test.mjs` for signature tampering checks.

For browser acceptance, use a development Supabase Auth fixture for each role. Sign in as a student, browse and request pickup, then confirm and collect as the assigned kitchen, and verify the history, review eligibility and pilot report. Exercise the same flow at phone width and check that a separate student and kitchen cannot read the order.

## Deployment and launch

1. Provision an isolated staging Supabase project and apply migrations. Use fixtures only in staging or development. Set the two environment values from `.env.example` in the matching Vercel environment.
2. Configure Supabase Auth email templates, sender, redirect allowlist and recovery flow. Bootstrap the first admin through a privileged database session. Smoke-test the deployment and run the role and concurrency checks before enabling live requests.
3. Confirm participating kitchens, consent for published contacts, exact pickup points, handoff schedules, availability, real prices and support coverage. Confirm campus access with the responsible local authority.
4. Confirm the platform's licensing obligations independently of each kitchen's registration or licensing. FSSAI's March 2026 order says marketplaces that list food businesses and facilitate website orders or transactions require a central licence. Obtain professional review of applicable obligations, privacy disclosures, marketplace terms, and consumer cancellation and refund handling before publishing them. [FSSAI order](https://fssai.gov.in/upload/advisories/2026/03/69baca7e9787aCompliance%20Obligation%20ONDC%20Model.pdf) · [FoSCoS](https://foscos.fssai.gov.in/)
5. Payment verification helpers are groundwork. Before activating online payment, onboard a sandbox account, implement provider order creation and checkout, store provider identifiers with unique constraints, bind amount and currency to the order snapshot, and apply signed webhook events transactionally with provider event-ID deduplication. Confirm marketplace payout onboarding and settlement obligations before collecting or settling for partners. [Razorpay webhooks](https://razorpay.com/docs/webhooks/) · [Razorpay Route](https://razorpay.com/route/)

## Current limits

The cart supports one offer per checkout with multiple servings. Fulfillment uses scheduled pickup and payment arranged at pickup. Online checkout, payment and refund ledgers, commissions, settlements, delivery, recurring subscriptions, and service-area editing remain incomplete. Kitchen review records registration metadata. Private document uploads and verification of the registration remain operational work. Account addresses are stored for future fulfillment support. The site information pages describe the current workflow and need legal review for commercial use.

The homepage thali is an original AI-generated editorial illustration. It is illustrative site photography, separate from the photos attached to individual kitchen offers.

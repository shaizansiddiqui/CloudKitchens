# Homefin

Homefin is an AMU student meal pickup marketplace built with Next.js App Router, TypeScript, and Supabase. Students browse, compare, and preorder meals. Assigned kitchen staff manage meals, offers, and pickups, and marketplace admins approve offers, handle support, and control live booking.

## Run locally

Use Node.js 22 and npm. From the repository root, run:

```sh
npm ci
cp -n .env.example .env.local
```

Start and seed the local database using the steps below. Copy the API URL and publishable key from `supabase status` into `.env.local`, then run `npm run dev` and open [http://localhost:3000](http://localhost:3000). Opening [/api/health](http://localhost:3000/api/health) should return HTTP 200 and `{"status":"ok"}`.

## Verify changes

```sh
npm run lint
npm run type-check
npm run build
```

Run `npm run start` after the build to serve it locally. Stop the development server first if it is using port 3000.

## Supabase credentials

Use a separate Supabase instance for each environment. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` together using the URL and publishable key from that environment's instance.

| Environment | Supabase instance | Where to set the values |
| --- | --- | --- |
| Development | Local Supabase or a dedicated development project | Ignored `.env.local` |
| Staging | Dedicated staging project | Vercel Preview, scoped to the staging branch |
| Production | Dedicated production project | Cloudflare Worker build and runtime settings |

Browser forms use Next.js server actions. The server calls Supabase Auth and PostgREST with the publishable key and, for signed-in requests, the user session token. Use synthetic data in development and staging. Keep actual environment files out of Git. The `NEXT_PUBLIC_` prefix makes values available to browser code, so use only the publishable key there. Store any future server-only credentials in the matching environment without the prefix. Redeploy after updating hosted values.

Set `SITE_URL` to the canonical HTTPS origin in the production environment. The app uses it for canonical tags, breadcrumb URLs and `/sitemap.xml`. After deployment, check that the production homepage and sitemap return HTTP 200 without a hosting-level `X-Robots-Tag: noindex` header, and submit the sitemap through the verified site's Sitemaps report in Google Search Console.

[Supabase environment management](https://supabase.com/docs/guides/deployment) · [Cloudflare Worker environment variables](https://developers.cloudflare.com/workers/configuration/environment-variables/)

## Cloudflare Workers

Use the Cloudflare Workers Free plan and a `workers.dev` HTTPS hostname or a domain you already own. The Worker uses OpenNext and serves the app's WebP files as static assets. It has no R2 or Cloudflare Images binding.

```sh
npm ci
npm run cloudflare:build
npm run cloudflare:preview
```

For production, configure `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and `SITE_URL` in both the Worker build environment and runtime settings. Set `AUTH_APP_URL` in the Worker runtime to the same HTTPS origin as `SITE_URL`. Use the corresponding origin and callback allowlist in Supabase Auth. Use the production values during any CLI build, including when a local `.env.local` exists.

Before deploying, set `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, and `AUTH_RATE_LIMIT_SECRET` in the Worker runtime. Use a dedicated production Redis instance and store the token and rate-limit secret as Worker secrets. The Worker uses Cloudflare's `cf-connecting-ip` header for the client IP. For unpublished local preview settings, place runtime values in the ignored `.dev.vars` file.

In Cloudflare Workers Builds, set the build command to `npm run cloudflare:build` and the deploy command to `npx opennextjs-cloudflare deploy --keep-vars`. Check the deployed homepage, `/api/health`, and signup and recovery with a real inbox before sharing the site. Check Worker CPU and request usage during the pilot. On Supabase Free, keep database exports off-site, back up approved photos separately, and test the restore in an isolated database.

## Recreate the local database

Install the Supabase CLI, a supported Docker runtime, and the PostgreSQL client (`psql`). Start Docker, then run these commands from the repository root:

```sh
supabase start
supabase db reset --local
psql --no-psqlrc --set ON_ERROR_STOP=1 \
  'postgresql://postgres:postgres@127.0.0.1:54322/postgres' \
  --file supabase/checks/access.sql \
  --file supabase/checks/bookings.sql \
  --file supabase/checks/booking-failures.sql \
  --file supabase/checks/reviews-support-reporting.sql \
  --file supabase/checks/production-catalogue.sql \
  --file supabase/checks/marketplace-expansion.sql \
  --file supabase/checks/partner-onboarding.sql \
  --file supabase/checks/offer-submission.sql \
  --file supabase/checks/publication.sql \
  --file supabase/checks/inventory-retries.sql \
  --file supabase/checks/collection-payment.sql \
  --file supabase/checks/fulfillment-payments.sql \
  --file supabase/checks/security-controls.sql \
  --file supabase/checks/pilot-controls.sql
```

The reset replaces the local database, applies the migrations, and loads synthetic data for Dodhpur and Sir Syed Nagar. Each successful check prints its result, including `Pilot controls checks passed` for the pilot configuration and booking-cap tests. The SQL checks simulate the database roles and Auth subjects for a signed-out visitor, two students, one staff member per kitchen, and an admin. Test changes roll back.

Use the seed only in development and staging. Apply production migrations without it, and bootstrap the first admin by adding a verified Auth user's ID to `public.marketplace_admins` through a privileged database session.

### Try catalogue publishing locally

With the local Supabase URL and publishable key set in `.env.local`, open [the kitchen catalogue](http://localhost:3000/catalogue). The demo accounts below share the local-only password `CloudKitchens-demo-05`.

| Account | Access |
| --- | --- |
| `staff-dodhpur@example.invalid` | Sample Dodhpur Kitchen |
| `staff-sir-syed@example.invalid` | Sample Sir Syed Kitchen |
| `admin@example.invalid` | Both kitchens and publication controls |
| `student-a@example.invalid` | Own bookings, eligible reviews, and booking support |
| `student-b@example.invalid` | Separate student bookings and access checks |

After signing in as staff, open **Meals & offers**. Edit and submit a seeded draft, or select **Create offer** to schedule a meal from the catalogue. Sign in as the admin and open **Offer approvals** to review and publish the submission. Open **View public offer** to check the student view. Hide the offer from its review page and reopen the same public link to confirm that it displays **Offer unavailable**. Seeded pickup windows use the day after the database reset.

Offer service dates use `Asia/Kolkata`. Pickup windows and cutoffs are stored as timestamps with time zone. Prices and fees use integer paise, and a missing meal price yields an unknown total. Booking rows store their own price and pickup details so those terms survive offer edits.

Row-level security limits booking and history reads to the owning student, assigned kitchen staff, and admins. Support cases are admin-only. Staff can submit their own kitchens' drafts for admin publication. Public review results omit booking IDs and student details. Booking and history writes go through the transactional workflow.

### Try booking locally

Paid meals require an enabled payment method. For a cash-only rehearsal, use a disposable local database, set `marketplace_settings.cash_collection_enabled` to true there and run the local app with `HOMEFIN_CASH_COLLECTION=true`. Free meals with no fees need no payment method.

Use the admin account above to select **Open booking** in Marketplace admin and confirm it. Open a published meal and sign in as `student-a@example.invalid` or `student-b@example.invalid` with the same demo password. Review the price and pickup details, enter a pickup name, and request a booking. Open **My bookings** to see status and history. Sign in as the assigned staff member and open **Kitchen order queue** to confirm or reject the request, mark a confirmed order ready, record payment, and then record collection.

Live booking starts paused. The database migration uses Supabase's `pg_cron` extension to release overdue request holds every minute. The default response window is 30 minutes, capped at pickup start. Use the **Response window** field in Marketplace admin to configure the window for future requests. Students can review eligible collected meals and send requests from **Get help with this booking**. Marketplace admins can open or resolve cases from **Support cases** and view booking events over the last 7 days, 30 days, or all time in Asia/Kolkata.

### Verify concurrent booking and scheduled expiry

Run this check on a seeded local Supabase instance with no other test traffic. Use the local publishable or anon key printed by `supabase status`.

```sh
LOCAL_SUPABASE_KEY='<local publishable or anon key>' node supabase/checks/booking-race.mjs
```

The check signs in as both seeded students, submits two booking requests in parallel for one serving, then retries the winner. It waits for `pg_cron` to expire the request and verifies that another scheduled run leaves stock unchanged. The check temporarily opens booking, uses a one-minute response window, and restores the settings and removes the synthetic offer on exit.

## Local Auth and pickup checks

Use a **disposable seeded local Supabase stack** with Mailpit and no external SMTP. These checks create a user, send local emails, enroll test factors and leave a synthetic paid order. Run the SQL suite and booking race first. Discard the test stack afterwards.

The HTTP checks use loopback only. For a separate stack, set `LOCAL_SUPABASE_PORT` and `LOCAL_MAILPIT_PORT` to its API and Mailpit ports and point the SQL commands at its matching local database. The commands below assume the default local ports.

```sh
export DISPOSABLE_SUPABASE=yes
export LOCAL_SUPABASE_KEY='<local publishable or anon key>'
node supabase/checks/auth-email.mjs
psql postgresql://postgres:postgres@127.0.0.1:54322/postgres -v ON_ERROR_STOP=1 \
  -c 'update public.marketplace_settings set live_booking_enabled=true, cash_collection_enabled=true'
node supabase/checks/auth-pickup.mjs
psql postgresql://postgres:postgres@127.0.0.1:54322/postgres -v ON_ERROR_STOP=1 \
  -c 'update private.security_settings set require_privileged_mfa=true'
node supabase/checks/auth-mfa.mjs
```

Run MFA last. It checks that staff and admin order reads require a verified authenticator. The enforcement setting remains enabled on the disposable database.

## Account verification and recovery

Local signup and password recovery use email codes. Get the verification or reset code from [local Mailpit](http://127.0.0.1:54324) and enter it on the account page. Restart the local Supabase stack after changing the Auth templates in `supabase/config.toml`.

In staging and production, set the Supabase Auth Site URL to that environment’s HTTPS origin, enable email signups and confirmations, and configure SMTP. Copy the confirmation and recovery templates from `supabase/templates/` into the corresponding Auth email templates. Both templates include the code students enter on the site. Verify signup, email confirmation, and password reset using addresses you control before inviting students. [Supabase Auth email templates](https://supabase.com/docs/guides/auth/auth-email-templates)

Apply migrations to the dedicated staging instance before loading synthetic fixtures. Test publication, booking and pickup, support, and role isolation in staging before promoting a release.

## Production catalogue

Use a dedicated Supabase database and a hosting scope eligible for commercial use. Apply the migrations without running the seed. Add the public Supabase URL and publishable key to the production hosting environment, and keep database credentials outside the app. After creating and verifying the first Auth account, grant it admin access in a privileged SQL session. Substitute its exact Auth user UUID.

```sql
insert into public.marketplace_admins (user_id)
select id from auth.users
where id = '<verified-auth-user-id>'::uuid and email_confirmed_at is not null;
```

Before creating offers, run the following in the production database as its owner.

```sql
update public.marketplace_settings
set live_booking_enabled = false, require_publishable_offer_details = true
where singleton;
```

Add the confirmed kitchens, meals, and current dinner offers in the catalogue. Use public HTTPS URLs for approved photos. Submit each offer for approval, then publish it as an admin. Verify that edits show up in public browsing and comparison and that hiding an offer removes it from the catalogue and its direct meal URL.

Point the approved domain at the production deployment and verify HTTPS. Monitor `/api/health` for database readiness and use hosting runtime error logs to investigate failures. Confirm the backup schedule and test a restore before launch. Cover approved photo files in the backup plan if they are stored separately from the database.

[Supabase local setup](https://supabase.com/docs/guides/local-development) · [Database reset](https://supabase.com/docs/reference/cli/supabase-db-reset)


## Marketplace expansion

See [Marketplace operations](docs/marketplace.md) for feature flags, database relationships, API entry points, verification and launch requirements. Run the provider signature tests with `node --test tests/payments.test.mjs`.

### Social sign-in

1. Set `AUTH_APP_URL` to the canonical Homefin origin. Add
   `<AUTH_APP_URL>/auth/callback` to the Supabase Auth redirect allowlist. For local
   development on port 3000, use `http://localhost:3000/auth/callback`.
2. Enable Google and Facebook in Supabase Auth and enter each provider's
   credentials there. Register the Supabase callback URL shown in each provider's
   settings with the corresponding provider. [Google](https://supabase.com/docs/guides/auth/social-sign-in/auth-google) · [Facebook](https://supabase.com/docs/guides/auth/social-sign-in/auth-facebook)

Store provider credentials in Supabase. In staging, complete each social sign-in
and check that it returns to the page that prompted sign-in.

### Production security rollout

- Configure a dedicated Upstash Redis instance for authentication throttling. Set the four server-only auth rate-limit variables in `.env.example`. Use a trusted hosting header containing a single client IP which the hosting edge strips and overwrites. Password, account email, and authenticator actions fail closed in production if throttling is unavailable. Keep Supabase Auth's own rate limits enabled because clients can also reach the provider directly.
- Apply the booking and MFA migrations, then have current administrators and kitchen staff enroll and verify a TOTP authenticator from **Profile → Authenticator verification**. Rehearse recovery with a separate administrator before enabling enforcement. From the production database administrator console, enable it with `update private.security_settings set require_privileged_mfa = true where singleton;`. Confirm AAL1 is denied and AAL2 can operate the workspace. The migration leaves enforcement off during enrollment.
- Kitchen owners upload offer photos from their device. The app stores them in the public `offer-photos` Supabase Storage bucket. Configure explicit controlled HTTPS origins in `OFFER_PHOTO_ORIGINS` only for existing externally hosted photos; those hosts remain hidden until approved.
- Verify production JWT signing-key rotation and use a short access-token expiry. The app revokes the current Supabase session on sign-out, and previously issued access tokens expire according to the provider configuration. Confirm auth redirect origins and effective CORS and response headers on the deployed host.
- Keep `supabase/seed.sql` out of production. Check for demo identities and verify provider password hashing, OTP rate limits, audit-log redaction, and key rotation in the deployed project. Configure the Razorpay webhook at `/api/payments/razorpay` when enabling online payments.

See [Fulfillment and payments](docs/fulfillment-payments.md) for the staging walkthrough, rollout flags, reconciliation, and launch checklist.

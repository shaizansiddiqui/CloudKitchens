# Homefin fulfillment and payments

Checkout can offer Cash on pickup (or Cash on delivery) alongside Razorpay. Cash is preselected when enabled. Students can open Razorpay immediately after placing a preorder or pay later from My bookings. Razorpay Checkout requires a bill of at least ₹1. Kitchen staff record cash against the bill at handoff.

Both checkout and the single-serving meal form recheck payment availability on submission. Disable all payment methods and verify a paid meal cannot be reserved from either screen. A zero-total booking should still work. Re-enable cash, reopen checkout, then turn cash off before submitting. The application should ask for a new selection without placing a hold.

## Test-mode walkthrough

Use a disposable Supabase project with synthetic data. Apply the migrations, load the seed, and use the student, staff, and admin accounts in the README. Run the app with Node.js 22. Enable live booking only on that disposable project.

```sql
update public.marketplace_settings
set live_booking_enabled = true, delivery_enabled = true, cash_collection_enabled = true
where singleton;
```

Set `HOMEFIN_DELIVERY=true`, `HOMEFIN_CASH_COLLECTION=true`, `HOMEFIN_PAYMENT_MODE=test`, and `HOMEFIN_SIMULATED_QR=true` locally or on an isolated staging Worker. Use that project's legacy Supabase `service_role` JWT as `SUPABASE_SERVICE_ROLE_KEY` on the server. Keep production and staging databases, keys, and webhook endpoints separate.

For provider testing, set `HOMEFIN_ONLINE_CHECKOUT=true` and use Razorpay Test Mode keys. Enable automatic capture for the test account and configure an HTTPS webhook at `/api/payments/razorpay` with a separate webhook secret. Subscribe to `payment.captured`, `refund.created`, `refund.processed`, and `refund.failed`. A live QR pilot also requires `qr_code.credited`. Check webhook responses and replay failed deliveries in the provider Dashboard. [Razorpay webhook validation guide](https://razorpay.com/docs/webhooks/validate-test/)

1. Register a kitchen with a free counter, residential pickup with an unpublished address, and ₹30 delivery to a test PIN code. Check the student preview and confirm the proposal in Admin → Partners and features. In the kitchen queue, open Fulfillment settings to change a window or charge. Publish a ₹100 offer whose booking cutoff is before the selected service windows.
2. Book one serving at the counter and verify the ₹100 bill. Confirm the request, mark it ready, count the cash and record it from the booking before recording collection. Print the receipt and verify it says “Cash received.”
3. Book residential pickup. Check that browsing and the requested booking show only the neighborhood. Confirm the booking and check the exact address with the student account. At Ready, choose Show UPI QR and verify the “Test payment” label. Use Simulate verified QR payment and check that both screens show the payment and offer a receipt. For expiry, wait until the QR expires and verify that a replacement is issued only after resolving the old attempt.
4. Book two servings for delivery. Verify ₹200 plus ₹30 and reject an unsupported PIN code. Try a saved address and a new address. Confirm, prepare, mark out for delivery and arrived, then record delivery. With Pay online later, verify “Delivered · Payment due” and use My bookings to open Checkout. Check capture in Razorpay Test Mode and confirm the matching Homefin receipt.
5. On a separate order, select Pay online now. Close Checkout or use a failing test payment, then retry from the same booking. Compare the booking, servings and Razorpay order references. After a successful capture, check “Paid · Awaiting kitchen confirmation,” then reject the booking and verify “Refund pending.” In Admin → Bills and payments, issue the refund and verify its final status against Razorpay. [Razorpay Test Mode testing guide](https://razorpay.com/blog/payment-gateway-testing)
6. Replay a captured webhook and a refund webhook. Check that each provider reference appears once and a late pending refund event leaves the processed refund intact. Try to confirm cash from two staff sessions and verify only one receipt. Repeat with a pending online payment and verify both cash confirmations are blocked. Check that staff from another kitchen cannot read the bill or address or take payment.

Run the repository checks on the disposable environment.

```sh
node --test tests/payments.test.mjs
psql "$LOCAL_DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/checks/fulfillment-payments.sql
node supabase/checks/booking-race.mjs
```

## Payment operations

- A bill uses the terms at booking time. Existing pickup fees remain per serving. Configured fulfillment fees apply once per order. Delivery eligibility currently uses the full six-digit PIN code. Previously saved addresses need a PIN code before they can be selected for delivery.
- Collection and delivery completion are blocked in the database until a non-duplicate payment is recorded for a non-zero bill. Staff record cash, UPI or online payment first; zero-value bills complete normally.
- Razorpay Checkout retries reuse the same provider order. The hosted session times out after ten minutes and the kitchen response deadline controls the serving reservation. An unresolved provider order continues to block QR and cash because the client-side timeout does not establish that settlement is impossible. A verified capture after cancellation or expiry creates a refund case.
- A QR has a provider expiry. Homefin checks the provider state and payments before replacing or closing it. A definitive provider rejection releases the payment attempt. An attempt whose provider details were never exposed can be replaced after 16 minutes. For an ambiguous provider response, use the booking and attempt references to find the unused provider record during reconciliation. The admin workflow handles duplicate, pending and failed refunds. A failed refund with a provider reference can be checked again in Homefin and needs provider follow-up if it remains failed.
- The simulated QR encodes a test marker. The staff simulation action creates a synthetic provider event and runs the settlement transaction. No payment app or money movement is involved.
- Admins issue refunds after reviewing each case. For cash refunds, the kitchen returns the money and an admin records the return. For digital refunds, Homefin uses an idempotent request and records the provider's status. [Razorpay idempotent refunds](https://razorpay.com/docs/api/refunds/normal-refunds-idempotent/)

## Launch checklist

- Keep the production live-booking switch paused. Keep both database fulfillment and cash flags false and all Worker payment flags disabled during rollout. Migrations leave the live-booking switch at its existing value. Verify its production value before deploying.
- Agree who the seller is, whose name appears on the bill, who receives Checkout and QR funds, who owes refunds, and who covers fees, taxes and chargebacks. The current bill shows the kitchen name and omits tax fields. Capture these decisions and validate them with the seller and payment provider before inserting live keys.
- Cash goes to the kitchen staff member at handoff. Digital payments go to the account connected to the Worker. The current integration does not route money to kitchens, split payments, or manage seller payouts.
- If Homefin collects for multiple kitchens, obtain a provider-approved marketplace arrangement before activation. Evaluate Razorpay Route linked accounts for kitchen onboarding and settlement. Confirm QR eligibility for that arrangement, transfer timing, reversal obligations, reconciliation, dispute handling and responsible operators. [Razorpay Route for marketplaces](https://razorpay.com/route/)
- Run the walkthrough in staging, including a real Razorpay Test Mode capture and refund, signed webhook replay, and simultaneous payment attempts. Record provider references, outcomes, and settlement evidence.
- Install provider and Supabase credentials as server-only Cloudflare Worker secrets. Require staff/admin MFA, validate RLS and confirm kitchen staff can see only their assigned bookings. Keep live QR off until the provider approves the account and the actual money flow is validated. [Razorpay QR API](https://razorpay.com/docs/api/qr-codes/)

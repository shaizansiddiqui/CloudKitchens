import { PickupCheck } from "../pickup-check";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { billing, canCollect, cashCollectionEnabled, endedBooking, paymentStatus, type PaymentPermission, userRpc } from "../../payments/data";
import { CollectPayment, OnlinePayment, PaymentRefresh } from "../../payments/controls";
import { paymentFlags } from "../../payments/flags";
import { onlineMinimumPaise } from "../../payments/amount";
import { completionBlocked, completionNotice } from "../completion";
import { nextHandoff, statusLabels } from "../handoff";
import { catalogueAccess, money, pickupDate, supabase } from "../../catalogue/data";
import { isOfferId } from "../../meals/data";
import { submitReview } from "../../reviews/actions";
import { ratingFields, reviewSelect, type Review } from "../../reviews/data";
import { ReviewFeedback } from "../../reviews/views";
import { SubmitButton } from "../../submit-button";
import { changeBooking, requestSupport } from "../actions";
import { type Booking, bookingSelect, BookingTerms } from "../views";

function isBefore(timestamp: string) {
  return Date.now() < Date.parse(timestamp);
}

function canStudentCancel(booking: Booking) {
  const now = Date.now();
  return (booking.status === "requested" && Date.parse(booking.response_deadline_at) > now)
    || (booking.status === "confirmed" && Date.parse(booking.cancellation_cutoff_at) > now);
}

const bookingUpdates = {
  requested: ["Waiting for kitchen confirmation", "Your servings are held while the kitchen reviews the request."],
  confirmed: ["Pickup confirmed", "Check the pickup window below and wait for the kitchen to mark your meal ready."],
  ready: ["Ready for pickup", "Go to the listed pickup point and give the kitchen your pickup name."],
  collected: ["Meal collected", "You can review your meal or contact support about this booking."],
  rejected: ["Kitchen declined the request", "Check the status history for the reason."],
  expired: ["Request expired", "The kitchen did not confirm before the response deadline."],
  cancelled: ["Booking cancelled", "Check the status history for details."],
  preparing: ["Preparing", "The kitchen is preparing your meal."],
  out_for_delivery: ["Out for delivery", "Your meal is on its way."],
  arrived: ["Arrived", "Meet the kitchen staff at your delivery address."],
  delivered: ["Delivered", "You can contact support about this booking."],
} satisfies Record<Booking["status"], [string, string]>;

type History = { id: string; status: Booking["status"]; happened_at: string; reason: string | null };

export default async function BookingPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; support?: string; pay?: string }>;
}) {
  const { id } = await params;
  if (!isOfferId(id)) notFound();
  const access = await catalogueAccess();
  if (!access) redirect("/auth?next=" + encodeURIComponent("/bookings/" + id));
  const [{ error, support, pay }, [booking], history, billData, [handoff], cash, permissions] = await Promise.all([
    searchParams,
    supabase<Booking[]>(`/rest/v1/bookings?select=${bookingSelect}&id=eq.${id}`, access.token),
    supabase<History[]>(
      `/rest/v1/booking_history?select=id,status,happened_at,reason&booking_id=eq.${id}&order=happened_at,id`,
      access.token,
    ),
    billing(id, access.token),
    supabase<{ address: string | null; instructions: string | null }[]>(
      `/rest/v1/booking_handoff_details?select=address,instructions&booking_id=eq.${id}`, access.token,
    ),
    cashCollectionEnabled(),
    userRpc<PaymentPermission | null>("payment_permissions", access.token, { target_booking: id }),
  ]);
  if (!booking) notFound();

  const student = booking.student_id === access.id;
  const { bill, payment, attempt } = billData;
  const flags = paymentFlags();
  const canCancel = canStudentCancel(booking);
  const active = !endedBooking(booking.status) && (booking.status !== "requested" || canCancel);
  const staff = permissions?.staff;
  const forward = staff && active ? nextHandoff(booking) : undefined;
  const blocked = Boolean(forward && completionBlocked(forward.status, booking.total_paise, bill?.amount, payment));
  const canPay = Boolean(bill?.amount && bill.amount === booking.total_paise && !payment && active);
  const canPayOnline = flags.online && (bill?.amount ?? 0) >= onlineMinimumPaise;
  const canReview = student && ["collected", "delivered"].includes(booking.status);
  const [review] = canReview ? await supabase<(Review & { hidden: boolean })[]>(
    `/rest/v1/reviews?select=${reviewSelect},hidden&booking_id=eq.${id}`, access.token,
  ) : [];

  return (
    <main>
      <nav><Link href={student ? "/bookings" : "/kitchen"}>{student ? "My bookings" : "Kitchen order queue"}</Link></nav>
      {access.admin && <p><Link href={`/admin?booking=${id}#support`}>Support cases for this booking</Link></p>}
      <header className="marketplace-heading"><h1>{booking.offer?.meal?.name ?? "Booking details"}</h1></header>
      {error && <p role="alert">{error}</p>}
      <section className="card order-summary" aria-label="Agreed booking terms">
        <h2>{booking.fulfillment_kind === "delivery" && booking.status === "confirmed" ? "Delivery confirmed" : bookingUpdates[booking.status][0]}
          {["delivered", "collected"].includes(booking.status) && !payment && Boolean(bill?.amount) && " · Payment due"}</h2>
        {student && <p>{booking.fulfillment_kind === "delivery" && booking.status === "confirmed" ? "Check your delivery window below." : bookingUpdates[booking.status][1]}</p>}
        <BookingTerms booking={booking} />
        {handoff?.address && <p><strong>Handoff address</strong> · {handoff.address}</p>}
        {handoff?.instructions && <p>{handoff.instructions}</p>}
        {forward && !blocked && <form action={changeBooking.bind(null, id, forward.status, "order")}>{forward.status === "collected" && <PickupCheck />}
                  <SubmitButton>{forward.label}</SubmitButton></form>}
        {forward && blocked && <p className="notice notice-warning" role="alert">
          {completionNotice} {canPay ? <a href="#payment">Record the payment</a> : "Ask an administrator to review the payment before handoff."}
        </p>}
        {student && canCancel && (
          <details><summary>Cancel booking</summary>
            <form action={changeBooking.bind(null, id, "cancelled", "student")}>
              <p>Cancelling releases your booking.</p><SubmitButton>Confirm cancellation</SubmitButton>
            </form>
          </details>
        )}
        {student && !canCancel && ["confirmed", "ready"].includes(booking.status) && (
          <p>Online cancellation is closed. <a href="#support">Ask for help with this booking</a>.</p>
        )}
      </section>
      {bill && <section className="card" id="payment">
        <h2>{staff && canCollect(booking.status) && canPay ? "Collect payment" : "Payment"}</h2>
        <p>Bill HF-{bill.number} · {money.format(bill.amount / 100)}</p>
        <p role="status">{bill.amount === 0 ? "No payment required" : paymentStatus(payment, booking.status, Boolean(attempt))}</p>
        <p><Link href={`/bookings/${id}/bill`}>{payment ? "View bill and receipt" : "View printable bill"}</Link></p>
        {payment && <p>This booking’s payment has been recorded.</p>}
        {canPay && student && cash && booking.payment_choice === "cash" && !attempt
          && <p>{booking.fulfillment_kind === "delivery" ? "Pay cash when your meal is delivered." : "Pay cash when you pick up your meal."}</p>}
        {canPay && student && canPayOnline && <OnlinePayment booking={id} first={pay === "1"} testMode={flags.test} />}
        {canPay && student && !canPayOnline && !(cash && booking.payment_choice === "cash") && <p>{booking.payment_choice === "upi" && (flags.qr || flags.testQr)
          ? "Ask kitchen staff for the order’s UPI QR at handoff." : "Arrange payment with kitchen staff at handoff."}</p>}
        {canPay && staff && canCollect(booking.status) && (cash || flags.qr || flags.testQr) &&
          <CollectPayment booking={id} amount={bill.amount} showCash={cash} showQr={flags.qr || flags.testQr}
            activeQr={attempt?.state === "open" && attempt.method !== "online"
              ? { id: attempt.id, expiresAt: attempt.expires_at, expired: !isBefore(attempt.expires_at) } : null} />}
        <PaymentRefresh active={Boolean(attempt) || payment?.refund_status === "pending"
          || (student && active && !["collected", "delivered"].includes(booking.status))} />
      </section>}
      <section>
        <h2>Status history</h2>
        {history.length === 0 ? <p>No status updates are recorded yet.</p> : <ol className="booking-history order-timeline">
          {history.map(event => (
            <li key={event.id}>
              <strong className="booking-status">{statusLabels[event.status]}</strong> · {pickupDate.format(new Date(event.happened_at))} IST
              {event.reason && <p>{event.reason}</p>}
            </li>
          ))}
        </ol>}
      </section>
      {student && <section className="card" id="support">
        <h2>Get help with this booking</h2>
        {support === "received" && <p role="status" className="notice">Your request was sent to marketplace support.</p>}
        <form action={requestSupport.bind(null, id)}>
          <label>Category<select name="category" required defaultValue="">
            <option value="" disabled>Choose a category</option>
            <option value="delay">Pickup delay</option>
            <option value="cancellation">Cancellation</option>
            <option value="complaint">Other issue</option>
          </select></label>
          <label>How can we help?<textarea name="details" required maxLength={2000} /></label>
          <SubmitButton>Send support request</SubmitButton>
        </form>
      </section>}
      {canReview && (
        <section className="card" id="review">
          <h2>{review ? "Your review" : "Review this meal"}</h2>
          {review ? (
            <>
              {review.hidden && <p>Your review is hidden from the public meal page.</p>}
              <ReviewFeedback review={review} />
            </>
          ) : (
            <form action={submitReview.bind(null, id)}>
              {ratingFields.map(({ key, label }) => (
                <label key={key}>{label}
                  <select name={key} required defaultValue="">
                    <option value="" disabled>Choose a rating</option>
                    {[1, 2, 3, 4, 5].map(rating => <option key={rating} value={rating}>{rating} / 5</option>)}
                  </select>
                </label>
              ))}
              <label>Comment (optional)<textarea name="comment" maxLength={1000} /></label>
              <SubmitButton>Submit review</SubmitButton>
            </form>
          )}
        </section>
      )}
    </main>
  );
}

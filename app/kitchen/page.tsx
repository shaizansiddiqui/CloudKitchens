import { PickupCheck } from "../bookings/pickup-check";
import Link from "next/link";
import { redirect } from "next/navigation";
import { accountUrl } from "../auth/destination";
import { canCollect, paymentStatus, type Payment } from "../payments/data";
import { nextHandoff } from "../bookings/handoff";
import { changeBooking } from "../bookings/actions";
import { completionBlocked } from "../bookings/completion";
import { type Booking, bookingSelect, BookingTerms } from "../bookings/views";
import { Workspace, workspaceKitchens, WorkspaceNotice } from "../catalogue/workspace";
import { SubmitButton } from "../submit-button";
import { catalogueAccess, pickupDate, supabase } from "../catalogue/data";
import { queueOrder, responseLabel, responseWindow } from "./queue";
import { QueueWatcher } from "./queue-watcher";

type QueueBooking = Booking & { bill: { amount: number; payments: Payment[] } | null };

function pastResponseDeadline(booking: Booking, now: number) {
  return booking.status === "requested" && Date.parse(booking.response_deadline_at) <= now;
}

function queueState(bookings: QueueBooking[] | null) {
  const now = Date.now();
  const open = bookings ? queueOrder(bookings) : null;
  const waiting = open?.filter(booking => booking.status === "requested" && !pastResponseDeadline(booking, now)) ?? [];
  const overdue = open?.filter(booking => pastResponseDeadline(booking, now)) ?? [];
  return { now, open, waiting, overdue };
}

export default async function KitchenPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const access = await catalogueAccess();
  if (!access) redirect(accountUrl("signin", "/kitchen"));
  if (!access.admin && !access.kitchens.length) redirect("/partner");
  const [kitchens, bookings] = await Promise.all([
    workspaceKitchens(access),
    supabase<QueueBooking[]>(
      `/rest/v1/bookings?select=${bookingSelect},bill:booking_bills(amount,payments:booking_payments(amount,method,duplicate,refund_status))&status=in.(requested,confirmed,ready,preparing,out_for_delivery,arrived)&order=status,response_deadline_at,id${access.admin ? "" : `&kitchen_id=in.(${access.kitchens.join(",")})`}`,
      access.token,
    ).catch(() => null),
  ]);
  const { now, open, waiting, overdue } = queueState(bookings);
  return (
    <Workspace title="Kitchen order queue"
      action={<QueueWatcher renderedAt={open ? now : null} waitingIds={waiting.map(booking => booking.id)} />}>
      {waiting.length > 0 && <p className="notice notice-warning" role="alert">
        <strong>{waiting.length} request{waiting.length === 1 ? "" : "s"} awaiting your response.</strong>{" "}
        Earliest deadline {pickupDate.format(new Date(waiting[0].response_deadline_at))} IST. Confirm or reject each request before it expires.
      </p>}
      {overdue.length > 0 && <p className="notice notice-error" role="alert">
        {overdue.length} request{overdue.length === 1 ? "" : "s"} passed the response deadline. Servings return to stock at the next expiry run.
      </p>}
      <section aria-labelledby="managed-kitchens">
        <div className="market-section-head"><h2 id="managed-kitchens">Kitchens you manage</h2><Link className="secondary-button" href="/partner">Register a kitchen</Link></div>
        <div className="market-grid">{kitchens.map(kitchen => <article className="card" key={kitchen.id}>
          <h3>{kitchen.name}</h3><p>{kitchen.locality}{kitchen.suspended ? " · Suspended" : ""}</p>
          <div className="booking-actions">
            {!kitchen.suspended && <Link className="primary-link" href={`/kitchen/offers/new?kitchen=${kitchen.id}`}>Add a meal or offer</Link>}
            <Link href={`/kitchen/offers?kitchen=${kitchen.id}`}>Daily offers</Link>
            <Link href={`/kitchen/fulfillment/${kitchen.id}`}>Fulfillment settings</Link>
            <Link href={`/kitchen/bills?kitchen=${kitchen.id}`}>Bills</Link>
          </div>
        </article>)}</div>
      </section>
      <WorkspaceNotice error={error} />
      <h2>Open orders {open && open.length > 0 && <span className="queue-count">({open.length})</span>}</h2>
      {open === null ? <WorkspaceNotice error="The order queue couldn’t load. You can still manage your kitchens and meal offers." />
        : open.length === 0 && <p>There are no open orders.</p>}
      <div className="cards order-queue">
        {open?.map(booking => {
          const payment = booking.bill?.payments.find(item => !item.duplicate);
          const assigned = access?.kitchens.includes(booking.kitchen_id);
          const action = nextHandoff(booking);
          const blocked = Boolean(action && completionBlocked(action.status, booking.total_paise, booking.bill?.amount, payment));
          const expired = pastResponseDeadline(booking, now);
          const window = booking.status === "requested" ? responseWindow(booking.response_deadline_at, now) : null;
          return (
            <article className="card" key={booking.id}>
              <h2><Link href={`/bookings/${booking.id}`}>{booking.offer?.meal?.name ?? "View booking"}</Link></h2>
              <BookingTerms booking={booking} />
              {window && <p className={window.overdue ? "queue-deadline queue-deadline-overdue" : "queue-deadline"}>
                {responseLabel(booking.response_deadline_at, now)}
              </p>}
              {blocked && (payment || booking.bill?.amount !== booking.total_paise) &&
                <p role="alert">Ask an administrator to review the payment before handoff.</p>}
              {payment && <p>{paymentStatus(payment, booking.status)} · <Link href={`/bookings/${booking.id}/bill`}>Receipt</Link></p>}
              {assigned && canCollect(booking.status) && !payment && booking.bill?.amount === booking.total_paise && booking.total_paise > 0 &&
                <Link href={`/bookings/${booking.id}#payment`}>{blocked ? "Record payment to complete handoff" : "Collect payment"}</Link>}
              {assigned && action && !expired && !blocked && (
                <form action={changeBooking.bind(null, booking.id, action.status, "kitchen")}>
                  {action.status === "collected" && <PickupCheck />}
                  <SubmitButton>{action.label}</SubmitButton>
                </form>
              )}
              {!expired && (
                <form action={changeBooking.bind(null, booking.id, "cancelled", "kitchen")}>
                  <label>Reason<textarea name="reason" required maxLength={500} /></label>
                  <div className="booking-actions">
                    {assigned && booking.status === "requested" && (
                      <SubmitButton formAction={changeBooking.bind(null, booking.id, "rejected", "kitchen")}>Reject request</SubmitButton>
                    )}
                    <SubmitButton>Cancel booking</SubmitButton>
                  </div>
                </form>
              )}
            </article>
          );
        })}
      </div>
    </Workspace>
  );
}

import Link from "next/link";
import { redirect } from "next/navigation";
import { accountUrl } from "../auth/destination";
import { canCollect, paymentStatus, type Payment } from "../payments/data";
import { nextHandoff } from "../bookings/handoff";
import { changeBooking } from "../bookings/actions";
import { type Booking, bookingSelect, BookingTerms } from "../bookings/views";
import { Workspace, workspaceKitchens, WorkspaceNotice } from "../catalogue/workspace";
import { SubmitButton } from "../submit-button";
import { catalogueAccess, supabase } from "../catalogue/data";

type QueueBooking = Booking & { bill: { payments: Payment[] } | null };

function pastResponseDeadline(booking: Booking) {
  return booking.status === "requested" && Date.parse(booking.response_deadline_at) <= Date.now();
}

export default async function KitchenPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const access = await catalogueAccess();
  if (!access) redirect(accountUrl("signin", "/kitchen"));
  if (!access.admin && !access.kitchens.length) redirect("/partner");
  const [kitchens, bookings] = await Promise.all([
    workspaceKitchens(access),
    supabase<QueueBooking[]>(
      `/rest/v1/bookings?select=${bookingSelect},bill:booking_bills(payments:booking_payments(method,duplicate,refund_status))&status=in.(requested,confirmed,ready,preparing,out_for_delivery,arrived)&order=status,response_deadline_at,id${access.admin ? "" : `&kitchen_id=in.(${access.kitchens.join(",")})`}`,
      access.token,
    ).catch(() => null),
  ]);
  return (
    <Workspace title="Kitchen order queue">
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
      <h2>Open orders</h2>
      {bookings === null ? <WorkspaceNotice error="The order queue couldn’t load. You can still manage your kitchens and meal offers." />
        : bookings.length === 0 && <p>There are no open orders.</p>}
      <div className="cards order-queue">
        {bookings?.map(booking => {
          const payment = booking.bill?.payments.find(item => !item.duplicate);
          const assigned = access?.kitchens.includes(booking.kitchen_id);
          const action = nextHandoff(booking);
          const expired = pastResponseDeadline(booking);
          return (
            <article className="card" key={booking.id}>
              <h2><Link href={`/bookings/${booking.id}`}>{booking.offer?.meal?.name ?? "View booking"}</Link></h2>
              <BookingTerms booking={booking} />
              {payment && <p>{paymentStatus(payment, booking.status)} · <Link href={`/bookings/${booking.id}/bill`}>Receipt</Link></p>}
              {assigned && canCollect(booking.status) && !payment && booking.total_paise > 0 &&
                <Link href={`/bookings/${booking.id}#payment`}>Collect payment</Link>}
              {assigned && action && !expired && (
                <form action={changeBooking.bind(null, booking.id, action.status, "kitchen")}>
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

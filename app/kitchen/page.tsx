import Link from "next/link";
import { redirect } from "next/navigation";
import { accountUrl } from "../auth/destination";
import { changeBooking } from "../bookings/actions";
import { type Booking, bookingSelect, BookingTerms } from "../bookings/views";
import { Workspace, workspaceKitchens, WorkspaceNotice } from "../catalogue/workspace";
import { SubmitButton } from "../submit-button";
import { catalogueAccess, supabase } from "../catalogue/data";

function pastResponseDeadline(booking: Booking) {
  return booking.status === "requested" && Date.parse(booking.response_deadline_at) <= Date.now();
}

const forwardAction = {
  requested: { status: "confirmed", label: "Confirm request" },
  confirmed: { status: "ready", label: "Mark ready" },
  ready: { status: "collected", label: "Record collection" },
};

export default async function KitchenPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const access = await catalogueAccess();
  if (!access) redirect(accountUrl("signin", "/kitchen"));
  if (!access.admin && !access.kitchens.length) redirect("/partner");
  const [kitchens, bookings] = await Promise.all([
    workspaceKitchens(access),
    supabase<Booking[]>(
      `/rest/v1/bookings?select=${bookingSelect}&status=in.(requested,confirmed,ready)&order=status,response_deadline_at,id${access.admin ? "" : `&kitchen_id=in.(${access.kitchens.join(",")})`}`,
      access.token,
    ),
  ]);
  return (
    <Workspace title="Kitchen order queue">
      <section aria-labelledby="managed-kitchens">
        <div className="market-section-head"><h2 id="managed-kitchens">Kitchens you manage</h2><Link className="primary-link" href="/partner">Register a kitchen</Link></div>
        <div className="market-grid">{kitchens.map(kitchen => <article className="card" key={kitchen.id}>
          <h3>{kitchen.name}</h3><p>{kitchen.locality}{kitchen.suspended ? " · Suspended" : ""}</p>
          <div className="booking-actions"><Link href={`/catalogue#kitchen-${kitchen.id}`}>Add or edit meals</Link><Link href={`/kitchen/offers?kitchen=${kitchen.id}`}>Daily offers</Link></div>
        </article>)}</div>
      </section>
      <WorkspaceNotice error={error} />
      <h2>Open orders</h2>
      {bookings.length === 0 && <p>There are no open orders.</p>}
      <div className="cards order-queue">
        {bookings.map(booking => {
          const assigned = access?.kitchens.includes(booking.kitchen_id);
          const action = forwardAction[booking.status as keyof typeof forwardAction];
          const expired = pastResponseDeadline(booking);
          return (
            <article className="card" key={booking.id}>
              <h2><Link href={`/bookings/${booking.id}`}>{booking.offer?.meal?.name ?? "View booking"}</Link></h2>
              <BookingTerms booking={booking} />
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

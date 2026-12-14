import Link from "next/link";
import { BookingSignIn } from "../bookings/views";
import { manageCatalogue } from "../catalogue/actions";
import { SubmitButton } from "../submit-button";
import { Workspace, WorkspaceNotice } from "../catalogue/workspace";
import { catalogueAccess, pickupDate, supabase } from "../catalogue/data";
import { isOfferId } from "../meals/data";
import { type Review, reviewSelect } from "../reviews/data";
import { ReviewFeedback } from "../reviews/views";
import { moderateReview, saveSupportCase, toggleKitchenSuspension } from "./actions";
import { supportCategories, type SupportCategory } from "./data";

type Report = Record<"requested" | "collected" | "repeat_orders" | "cancelled", number>;
type AdminReview = Review & { booking_id: string; hidden: boolean };
type SupportCase = {
  id: string;
  booking_id: string;
  category: SupportCategory;
  details: string;
  created_at: string;
  resolved_at: string | null;
};

function CaseFields({ entry }: { entry?: SupportCase }) {
  return (
    <>
      <label>Category
        <select name="category" required defaultValue={entry?.category ?? ""}>
          <option value="" disabled>Choose a category</option>
          {Object.entries(supportCategories).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <label>Case details<textarea name="details" required maxLength={2000} defaultValue={entry?.details} /></label>
    </>
  );
}

export default async function AdminPage({ searchParams }: {
  searchParams: Promise<{ booking?: string; error?: string; reviews?: string; cases?: string; period?: string; notice?: string }>;
}) {
  const { booking, error, reviews, cases, period, notice } = await searchParams;
  const access = await catalogueAccess();
  const filterBooking = typeof booking === "string" && isOfferId(booking) ? booking : null;
  const reviewPage = Math.max(1, Number.parseInt(reviews ?? "", 10) || 1);
  const casePage = Math.max(1, Number.parseInt(cases ?? "", 10) || 1);
  const pageSize = 20;
  const days = period === "7" ? 7 : period === "30" ? 30 : null;
  const kolkataDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", dateStyle: "short" });
  const today = new Date();
  const end = kolkataDay.format(today);
  const start = days ? kolkataDay.format(new Date(today.getTime() - (days - 1) * 86_400_000)) : null;
  const reportData = access?.admin ? await Promise.all([
    supabase<Report>(start
      ? "/rest/v1/rpc/booking_report_for_period?" + new URLSearchParams({ period_start: start, period_end: end })
      : "/rest/v1/rpc/booking_report", access.token),
    supabase<AdminReview[]>(
      `/rest/v1/reviews?select=${reviewSelect},booking_id,hidden&order=created_at.desc,id&limit=${pageSize + 1}&offset=${(reviewPage - 1) * pageSize}`,
      access.token,
    ),
    supabase<SupportCase[]>(
      `/rest/v1/support_cases?select=id,booking_id,category,details,created_at,resolved_at&order=resolved_at.asc.nullsfirst,created_at.desc,id&limit=${pageSize + 1}&offset=${(casePage - 1) * pageSize}${filterBooking ? `&booking_id=eq.${filterBooking}` : ""}`, access.token,
    ),
    supabase<{ live_booking_enabled: boolean; response_minutes: number }[]>(
      "/rest/v1/marketplace_settings?select=live_booking_enabled,response_minutes", access.token,
    ),
    supabase<{ id: string; name: string; locality: string; suspended: boolean }[]>(
      "/rest/v1/kitchens?select=id,name,locality,suspended&order=name", access.token,
    ),
  ]) : null;
  const bookingFilter = (filterBooking ? "&booking=" + filterBooking : "") + (days ? "&period=" + days : "");

  return (
    <Workspace admin title="Marketplace admin" action={<div className="hero-actions"><Link href="/catalogue">Kitchen catalogue</Link></div>}>
      <WorkspaceNotice error={error} notice={notice} />
      {!access && <BookingSignIn path="/admin" />}
      {access && !access.admin && <p>Use an admin account to manage reviews, support cases, and reports.</p>}
      {reportData && (() => {
        const [report, reviewRows, caseRows, [settings], kitchens] = reportData;
        return (
          <>
            {settings && <section className="card">
              <h2>Live booking</h2>
              <p>Booking is {settings.live_booking_enabled ? "open" : "paused"}. Pausing blocks new requests. Published offers stay visible and existing bookings can still be managed.</p>
              <details><summary>{settings.live_booking_enabled ? "Pause booking" : "Open booking"}</summary>
                <form action={manageCatalogue}>
                  <input type="hidden" name="workspace" value="/admin" />
                  <input type="hidden" name="operation" value="booking_switch" />
                  <input type="hidden" name="enabled" value={String(!settings.live_booking_enabled)} />
                  <SubmitButton>Confirm {settings.live_booking_enabled ? "pause" : "opening"}</SubmitButton>
                </form>
              </details>
              <form action={manageCatalogue}>
                <input type="hidden" name="workspace" value="/admin" />
                <input type="hidden" name="operation" value="response_window" />
                <label>Response window (minutes)
                  <input type="number" name="response_minutes" min="1" max="1440" defaultValue={settings.response_minutes} required />
                </label>
                <p>Applies to new requests. The response deadline is capped at pickup start.</p>
                <SubmitButton>Save response window</SubmitButton>
              </form>
            </section>}
            <section className="card" id="kitchens">
              <h2>Kitchens</h2>
              <p>Suspend a kitchen to hide its public offers and block new bookings. Existing bookings remain manageable.</p>
              {kitchens.length === 0 ? <p>No kitchens.</p> : <div className="cards">{kitchens.map(kitchen => (
                <article key={kitchen.id} className="card">
                  <h3>{kitchen.name}</h3>
                  <p>{kitchen.locality} · {kitchen.suspended ? "Suspended" : "Active"}</p>
                  <form action={toggleKitchenSuspension.bind(null, kitchen.id, !kitchen.suspended)}>
                    <SubmitButton>{kitchen.suspended ? "Reactivate kitchen" : "Suspend kitchen"}</SubmitButton>
                  </form>
                </article>
              ))}</div>}
            </section>

            <section className="card">
              <h2>Booking report</h2>
              <p>{start ? start + " to " + end : "All time"} · Asia/Kolkata</p>
              <form action="/admin">
                {filterBooking && <input type="hidden" name="booking" value={filterBooking} />}
                <label>Reporting period<select name="period" defaultValue={days ?? ""}>
                  <option value="">All time</option>
                  <option value="7">Last 7 days</option>
                  <option value="30">Last 30 days</option>
                </select></label>
                <button>Apply reporting period</button>
              </form>
              <dl className="offer-details">
                <div><dt>Requested</dt><dd>{report.requested}</dd></div>
                <div><dt>Collected</dt><dd>{report.collected}</dd></div>
                <div><dt>Repeat orders</dt><dd>{report.repeat_orders}</dd></div>
                <div><dt>Cancelled</dt><dd>{report.cancelled}</dd></div>
              </dl>
            </section>

            <section id="support">
              <h2>Support cases</h2>
              {filterBooking && (
                <p><Link href={`/bookings/${filterBooking}`}>View linked booking</Link> · <Link href="/admin#support">Show all cases</Link></p>
              )}
              <details className="card" open={filterBooking ? true : undefined}>
                <summary>Open a support case</summary>
                <form action={saveSupportCase.bind(null, filterBooking, null)}>
                  <label>Booking ID<input name="booking_id" required defaultValue={filterBooking ?? ""} readOnly={Boolean(filterBooking)} /></label>
                  <CaseFields />
                  <button>Open case</button>
                </form>
              </details>
              {caseRows.length === 0 && <p>No support cases.</p>}
              <div className="cards">
                {caseRows.slice(0, pageSize).map(entry => (
                  <article key={entry.id} className="card">
                    <h3>{supportCategories[entry.category]}</h3>
                    <p>{entry.resolved_at ? "Resolved" : "Open"} · <Link href={`/bookings/${entry.booking_id}`}>View booking and history</Link></p>
                    <p>Opened {pickupDate.format(new Date(entry.created_at))} IST</p>
                    {entry.resolved_at ? (
                      <>
                        <p>Resolved {pickupDate.format(new Date(entry.resolved_at))} IST</p>
                        <p>{entry.details}</p>
                      </>
                    ) : (
                      <form action={saveSupportCase.bind(null, filterBooking, entry.id)}>
                        <CaseFields entry={entry} />
                        <div className="booking-actions">
                          <button name="operation" value="save">Save changes</button>
                          <button name="operation" value="resolve">Resolve case</button>
                        </div>
                      </form>
                    )}
                  </article>
                ))}
              </div>
              <div className="booking-actions">
                {casePage > 1 && <Link href={`/admin?cases=${casePage - 1}&reviews=${reviewPage}${bookingFilter}#support`}>Previous cases</Link>}
                {caseRows.length > pageSize && <Link href={`/admin?cases=${casePage + 1}&reviews=${reviewPage}${bookingFilter}#support`}>Next cases</Link>}
              </div>
            </section>

            <section id="moderation">
              <h2>Review moderation</h2>
              {reviewRows.length === 0 && <p>No reviews.</p>}
              <div className="cards">
                {reviewRows.slice(0, pageSize).map(review => (
                  <article key={review.id} className="card">
                    <h3>{review.hidden ? "Hidden review" : "Public review"}</h3>
                    <p><Link href={`/bookings/${review.booking_id}`}>View booking</Link></p>
                    <ReviewFeedback review={review} />
                    <form action={moderateReview.bind(null, review.id, !review.hidden)}>
                      <button>{review.hidden ? "Restore review" : "Hide review"}</button>
                    </form>
                  </article>
                ))}
              </div>
              <div className="booking-actions">
                {reviewPage > 1 && <Link href={`/admin?reviews=${reviewPage - 1}&cases=${casePage}${bookingFilter}#moderation`}>Previous reviews</Link>}
                {reviewRows.length > pageSize && <Link href={`/admin?reviews=${reviewPage + 1}&cases=${casePage}${bookingFilter}#moderation`}>Next reviews</Link>}
              </div>
            </section>
          </>
        );
      })()}
    </Workspace>
  );
}

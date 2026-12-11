import Link from "next/link";
import { catalogueAccess, supabase } from "../catalogue/data";
import { paymentSelect, paymentStatus, type Payment } from "../payments/data";
import { type Booking, bookingSelect, BookingSignIn, BookingTerms } from "./views";

type BookingSummary = Booking & { bill: { number: number; payments: Payment[] } | null };

export default async function BookingsPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const access = await catalogueAccess();
  const bookings = access
    ? await supabase<BookingSummary[]>(
      `/rest/v1/bookings?select=${bookingSelect},bill:booking_bills(number,payments:booking_payments(${paymentSelect}))&student_id=eq.${access.id}&order=requested_at.desc,id&limit=100`,
      access.token,
    ).catch(() => null)
    : [];
  return (
    <main className="bookings-page">
      <header className="marketplace-heading"><h1>My bookings</h1></header>
      {error && <p role="alert">{error}</p>}
      {!access && <BookingSignIn path="/bookings" />}
      {access && bookings === null && <p className="notice notice-error" role="alert">Your bookings couldn’t load. <Link href="/help">Get help</Link>.</p>}
      {access && bookings && (
        <>
          {bookings.length === 0 && <p>You have no bookings yet.</p>}
          <div className="cards booking-list">
            {bookings.map(booking => {
              const paid = booking.bill?.payments.find(item => !item.duplicate);
              return (
                <article className="card booking-list-card" key={booking.id}>
                  <h2><Link href={`/bookings/${booking.id}`}>{booking.offer?.meal?.name ?? "View booking"}</Link></h2>
                  <BookingTerms booking={booking} />
                  {booking.bill && <footer className="booking-actions booking-list-payment">
                    <span>{booking.total_paise ? paymentStatus(paid, booking.status) : "No payment required"}</span>
                    <Link href={`/bookings/${booking.id}/bill`}>{paid ? "View receipt" : "View bill"}</Link>
                  </footer>}
                </article>
              );
            })}
          </div>
        </>
      )}
    </main>
  );
}

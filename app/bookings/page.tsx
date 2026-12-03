import Link from "next/link";
import { catalogueAccess, supabase } from "../catalogue/data";
import { type Booking, bookingSelect, BookingSignIn, BookingTerms } from "./views";

export default async function BookingsPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const access = await catalogueAccess();
  const bookings = access
    ? await supabase<Booking[]>(
      `/rest/v1/bookings?select=${bookingSelect}&student_id=eq.${access.id}&order=requested_at.desc,id&limit=100`,
      access.token,
    )
    : [];
  return (
    <main>
      <header className="marketplace-heading"><h1>My bookings</h1></header>
      {error && <p role="alert">{error}</p>}
      {!access && <BookingSignIn path="/bookings" />}
      {access && (
        <>
          {bookings.length === 0 && <p>You have no bookings yet.</p>}
          <div className="cards">
            {bookings.map(booking => (
              <article className="card" key={booking.id}>
                <h2><Link href={`/bookings/${booking.id}`}>{booking.offer?.meal?.name ?? "View booking"}</Link></h2>
                <BookingTerms booking={booking} />
              </article>
            ))}
          </div>
        </>
      )}
    </main>
  );
}

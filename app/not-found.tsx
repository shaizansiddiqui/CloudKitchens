import Link from "next/link";

export default function NotFound() {
  return (
    <main className="guide-page">
      <h1>Page unavailable</h1>
      <p>Check the address or return to the marketplace. For a saved booking, sign in with the account you used to request it.</p>
      <div className="booking-actions guide-action">
        <Link className="primary-link" href="/explore">Browse dinners</Link>
        <Link href="/bookings">My bookings</Link>
      </div>
    </main>
  );
}

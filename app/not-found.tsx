import Link from "next/link";

export default function NotFound() {
  return (
    <main className="guide-page">
      <h1>Page not found</h1>
      <p>Check the address, browse current meals or return to the Homefin homepage.</p>
      <div className="booking-actions guide-action">
        <Link className="primary-link" href="/explore">Browse dinners</Link>
        <Link href="/">Home</Link>
      </div>
    </main>
  );
}

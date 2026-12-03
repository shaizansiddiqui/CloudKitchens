import Link from "next/link";
import { accountUrl } from "../auth/destination";
import { SubmitButton } from "../submit-button";
import { signIn } from "../catalogue/actions";
import { money, pickupDate, pickupTime } from "../catalogue/data";

export type Booking = {
  id: string;
  student_id: string;
  kitchen_id: string;
  status: "requested" | "confirmed" | "ready" | "collected" | "rejected" | "expired" | "cancelled";
  handoff_name: string;
  pickup_location: string;
  pickup_starts_at: string;
  pickup_ends_at: string;
  response_deadline_at: string;
  cancellation_cutoff_at: string;
  total_paise: number;
  quantity: number;
  offer: { meal: { name: string } | null } | null;
};

export const bookingSelect = "id,student_id,kitchen_id,status,handoff_name,pickup_location,pickup_starts_at,pickup_ends_at,response_deadline_at,cancellation_cutoff_at,total_paise,quantity,offer:daily_offers(meal:meals(name))";

export function BookingSignIn({ path }: { path: string }) {
  return (
    <form action={signIn} className="sign-in">
      <input type="hidden" name="return_to" value={path} />
      <label>Email<input type="email" name="email" autoComplete="username" required /></label>
      <label>Password<input type="password" name="password" autoComplete="current-password" required /></label>
      <SubmitButton>Sign in</SubmitButton>
      <div className="booking-actions account-links">
        <Link href={accountUrl("signup", path)}>Create student account</Link>
        <Link href={accountUrl("recover", path)}>Forgot password?</Link>
      </div>
    </form>
  );
}

export function BookingTerms({ booking }: { booking: Booking }) {
  return (
    <dl className="offer-details">
      <div><dt>Status</dt><dd className="booking-status">{booking.status}</dd></div>
      <div><dt>Servings</dt><dd>{booking.quantity}</dd></div>
      <div><dt>Agreed total</dt><dd>{money.format(booking.total_paise / 100)}</dd></div>
      <div><dt>Pickup name</dt><dd>{booking.handoff_name}</dd></div>
      <div className="pickup-ticket">
        <dt>Pickup</dt>
        <dd>{booking.pickup_location}</dd>
        <dd>{pickupDate.format(new Date(booking.pickup_starts_at))}–{pickupTime.format(new Date(booking.pickup_ends_at))} IST</dd>
      </div>
      {booking.status === "confirmed" && (
        <div><dt>Online cancellation cutoff</dt><dd>{pickupDate.format(new Date(booking.cancellation_cutoff_at))} IST</dd></div>
      )}
      {booking.status === "requested" && (
        <div><dt>Kitchen response due</dt><dd>{pickupDate.format(new Date(booking.response_deadline_at))} IST</dd></div>
      )}
    </dl>
  );
}

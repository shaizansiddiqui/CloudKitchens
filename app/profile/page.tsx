import Link from "next/link";
import { catalogueAccess, supabase } from "../catalogue/data";
import { addAddress, removeAddress, saveProfile } from "../market-actions";
import { FormFeedback, type FeedbackParams } from "../market-views";
import { SubmitButton } from "../submit-button";

export default async function ProfilePage({ searchParams }: { searchParams: Promise<FeedbackParams> }) {
  const access = await catalogueAccess();
  const data = access ? await Promise.all([
    supabase<{ display_name: string }[]>("/rest/v1/customer_profiles?select=display_name", access.token),
    supabase<{ id: string; accommodation: string; label: string; details: string; postal_code: string | null }[]>("/rest/v1/customer_addresses?select=id,accommodation,label,details,postal_code&order=label", access.token),
  ]) : null;
  return <main className="narrow-page"><header className="marketplace-heading"><h1>Your profile</h1></header><FormFeedback {...await searchParams} />
    <nav className="category-links quick-links" aria-label="Your marketplace activity">
      <Link href="/bookings">My bookings</Link><Link href="/favourites">Favourites</Link><Link href="/cart">Cart</Link><Link href="/help">Help &amp; support</Link>{access && <Link href="/auth/mfa">Authenticator verification</Link>}
    </nav>
    {!data ? <Link className="primary-link" href="/sign-in?next=/profile">Sign in</Link> : <>
      <form className="card" action={saveProfile}><label>Display name<input name="display_name" autoComplete="name" required maxLength={100} defaultValue={data[0][0]?.display_name} /></label><SubmitButton>Save profile</SubmitButton></form>
      <section><h2>Saved addresses</h2><p>Use saved addresses at checkout when the kitchen delivers to your PIN code.</p>
        {data[1].length > 0 && <ul>{data[1].map(address => <li key={address.id}><strong>{address.label}</strong> · {address.accommodation}
          <p>{address.details}{address.postal_code && ` · ${address.postal_code}`}</p><form action={removeAddress.bind(null, address.id)}><SubmitButton className="secondary-button">Remove address</SubmitButton></form></li>)}</ul>}
        <form className="card" action={addAddress}>
          <label>Address label<input name="label" required maxLength={80} placeholder="e.g. My hostel" /></label>
          <label>Accommodation<select name="accommodation" required><option value="hostel">Hostel</option><option value="pg">PG</option><option value="rented">Rented accommodation</option><option value="other">Other</option></select></label>
          <label>Delivery PIN code<input name="postal_code" inputMode="numeric" pattern="[1-9][0-9]{5}" maxLength={6} /></label>
          <label>Address details<textarea name="details" required maxLength={300} /></label><SubmitButton>Save address</SubmitButton>
        </form>
      </section>
    </>}
  </main>;
}

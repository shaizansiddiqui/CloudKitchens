import Link from "next/link";
import { accountUrl } from "../auth/destination";
import { signOut } from "../catalogue/actions";
import { accountSession, catalogueAccess, SupabaseError, supabase } from "../catalogue/data";
import { addAddress, removeAddress, saveProfile } from "../market-actions";
import { FormFeedback, type FeedbackParams } from "../market-views";
import { SubmitButton } from "../submit-button";

const accommodationLabels = {
  hostel: "Hostel",
  pg: "PG",
  rented: "Rented accommodation",
  other: "Other",
};
const signInLabels = { email: "Email and password", google: "Google", facebook: "Facebook" };
const roleLabels = { admin: "Marketplace admin", kitchen: "Kitchen staff", student: "Student" };

type Address = {
  id: string;
  accommodation: keyof typeof accommodationLabels;
  label: string;
  details: string;
  postal_code?: string | null;
};

async function loadAddresses(userId: string, token: string) {
  const endpoint = "/rest/v1/customer_addresses";
  const fields = "id,accommodation,label,details";
  const filter = `&user_id=eq.${userId}&order=label,id`;
  try {
    const rows = await supabase<Address[]>(`${endpoint}?select=${fields},postal_code${filter}`, token);
    return { rows, supportsPin: true };
  } catch (error) {
    if (!(error instanceof SupabaseError) || error.code !== "42703") throw error;
    const rows = await supabase<Address[]>(`${endpoint}?select=${fields}${filter}`, token);
    return { rows, supportsPin: false };
  }
}

function ProfileLoadError({ section }: { section: string }) {
  return <p className="notice notice-error" role="alert">
    We couldn’t load {section}. <Link href="/profile" prefetch={false}>Try again</Link>
  </p>;
}

export default async function ProfilePage({ searchParams }: { searchParams: Promise<FeedbackParams> }) {
  const [session, feedback] = await Promise.allSettled([accountSession(), searchParams]);
  const access = session.status === "fulfilled" ? session.value : null;
  const data = access ? await Promise.allSettled([
    supabase<{ display_name: string }[]>(
      `/rest/v1/customer_profiles?select=display_name&user_id=eq.${access.id}&limit=1`, access.token,
    ),
    loadAddresses(access.id, access.token),
    catalogueAccess(),
  ]) : null;
  const [profile, addresses, membership] = data ?? [];
  const role = membership?.status === "fulfilled" ? membership.value?.role : undefined;
  const displayName = profile?.status === "fulfilled" ? profile.value[0]?.display_name : undefined;
  const signInMethods = Object.entries(signInLabels).filter(([provider]) =>
    access?.identities?.some(identity => identity.provider === provider),
  );

  return <main className="profile-page">
    <header className="marketplace-heading">
      <h1>Your profile</h1>
      {displayName && <p className="profile-name">{displayName}</p>}
    </header>
    {session.status === "rejected" ? <ProfileLoadError section="your account" /> : !access ? <>
      <p>Sign in to manage your profile and saved addresses.</p>
      <Link className="primary-link" href="/sign-in?next=/profile">Sign in</Link>
    </> : <>
      {feedback.status === "fulfilled" && <FormFeedback {...feedback.value} />}
      <nav className="category-links quick-links" aria-label="Your account">
        {role === "admin" && <Link href="/admin">Admin workspace</Link>}
        {role === "kitchen" && <Link href="/kitchen">Kitchen dashboard</Link>}
        {role === "student" && <>
          <Link href="/bookings">My bookings</Link>
          <Link href="/favourites">Favourites</Link>
          <Link href="/cart">Cart</Link>
        </>}
        <Link href="/help">Help &amp; support</Link>
      </nav>
      <div className="profile-layout">
        <div>
        <section aria-labelledby="profile-details">
          <h2 id="profile-details">Personal details</h2>
          {access.email && <dl className="profile-email">
            <dt>Account email</dt>
            <dd>{access.email} {access.email_confirmed_at && <span>· Verified</span>}</dd>
          </dl>}
          {role && <dl className="profile-email"><dt>Account role</dt><dd>{roleLabels[role]}</dd></dl>}
          {profile?.status === "fulfilled" ? <form className="card" action={saveProfile}>
            <label>Display name<input name="display_name" autoComplete="name" required maxLength={100}
              defaultValue={displayName} /></label>
            <SubmitButton>Save profile</SubmitButton>
          </form> : <ProfileLoadError section="your personal details" />}
        </section>
        <section aria-labelledby="saved-addresses">
          <h2 id="saved-addresses">Saved addresses</h2>
          {addresses?.status === "fulfilled" ? <>
            {addresses.value.supportsPin && <p>Use a saved address at checkout when a kitchen delivers to your PIN code.</p>}
            {addresses.value.rows.length === 0 ? <p>You haven’t saved any addresses yet.</p> :
              <ul className="profile-addresses">
                {addresses.value.rows.map(address => <li key={address.id}>
                  <div>
                    <strong>{address.label}</strong>
                    <p>{accommodationLabels[address.accommodation]}</p>
                    <p>{address.details}{address.postal_code && ` · ${address.postal_code}`}</p>
                  </div>
                  <form action={removeAddress.bind(null, address.id)}>
                    <SubmitButton className="secondary-button" aria-label={`Remove address: ${address.label}`}>Remove</SubmitButton>
                  </form>
                </li>)}
              </ul>}
            <form className="card" action={addAddress} aria-labelledby="add-address">
              <h3 id="add-address">Add an address</h3>
              <label>Address label<input name="label" required maxLength={80} placeholder="e.g. My hostel" /></label>
              <label>Accommodation<select name="accommodation" required>
                {Object.entries(accommodationLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
              </select></label>
              <label>Street address and landmark<textarea name="details" autoComplete="street-address" required maxLength={300} /></label>
              {addresses.value.supportsPin && <label>Delivery PIN code (optional)<input name="postal_code" autoComplete="postal-code"
                inputMode="numeric" pattern="[1-9][0-9]{5}" maxLength={6} /></label>}
              <SubmitButton>Save address</SubmitButton>
            </form>
          </> : <ProfileLoadError section="your saved addresses" />}
        </section>
        </div>
        <aside>
        <section aria-labelledby="account-security">
          <h2 id="account-security">Account security</h2>
          {signInMethods.length > 0 && <p>Sign-in methods: {signInMethods.map(([, label]) => label).join(", ")}</p>}
          <ul className="profile-security-links">
            <li><Link href="/auth/mfa">Manage authenticator</Link></li>
            {signInMethods.some(([provider]) => provider === "email")
              && <li><Link href={accountUrl("recover", "/profile")}>Reset password</Link></li>}
            <li><Link href="/privacy">Privacy policy</Link></li>
          </ul>
          <form action={signOut}><SubmitButton className="secondary-button">Sign out</SubmitButton></form>
        </section>
        </aside>
      </div>
    </>}
  </main>;
}

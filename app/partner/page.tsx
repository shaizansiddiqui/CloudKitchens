import { pageMetadata, publicPages } from "../seo";
import { Breadcrumbs } from "../breadcrumbs";
import Link from "next/link";
import { accountUrl } from "../auth/destination";
import { configured, catalogueAccess, supabase } from "../catalogue/data";
import { submitPartner } from "../market-actions";
import { FormFeedback, type FeedbackParams } from "../market-views";
import { FulfillmentFields } from "../fulfillment/fields";
import { SubmitButton } from "../submit-button";

const statusLabels = { pending: "Awaiting review", approved: "Approved", rejected: "Not approved" };

export const metadata = pageMetadata("/partner");

export default async function PartnerPage({ searchParams }: { searchParams: Promise<FeedbackParams> }) {
  const access = configured() ? await catalogueAccess() : null;
  const applications = access ? await supabase<{
    id: string; status: keyof typeof statusLabels; kitchen_name: string;
  }[]>(
    `/rest/v1/partner_applications?select=id,status,kitchen_name&applicant_id=eq.${access.id}&order=submitted_at.desc`, access.token,
  ) : [];
  const pending = applications.some(application => application.status === "pending");

  return <main className="narrow-page">
      <Breadcrumbs items={[{ label: publicPages["/partner"][0], path: "/partner" }]} />
    <header className="marketplace-heading"><h1>Register a kitchen</h1>
      <p>Apply to list a cloud kitchen, home kitchen, mess or tiffin service near AMU.</p>
    </header>
    <FormFeedback {...await searchParams} />
    {!access ? <nav className="booking-actions" aria-label="Kitchen account">
      <Link className="primary-link" href={accountUrl("signup", "/partner")}>Create kitchen owner account</Link>
      <Link href={accountUrl("signin", "/partner")}>Kitchen owner sign-in</Link>
    </nav> : <>
      {access.role === "kitchen" && <nav className="booking-actions" aria-label="Manage your kitchen">
        <Link className="primary-link" href="/kitchen/offers/new">Add a meal or offer</Link>
        <Link href="/kitchen">Open kitchen dashboard</Link>
      </nav>}
      {applications.length > 0 && <section aria-labelledby="applications">
        <h2 id="applications">Your applications</h2>
        <ul className="card">{applications.map(application => <li key={application.id}>{application.kitchen_name} · {statusLabels[application.status]}</li>)}</ul>
      </section>}
      {access.role === "admin" ? <p><Link href="/admin/partners">Review kitchen applications</Link> from your admin account. Use a separate kitchen account to register a kitchen.</p>
        : pending ? <p className="notice">You can register another kitchen after your current application is reviewed.</p>
        : <form className="card" action={submitPartner}>
          <label>Kitchen name<input name="kitchen_name" required maxLength={100} /></label>
          <label>Service locality<select name="locality" required><option>Dodhpur</option><option>Sir Syed Nagar</option></select></label>
          <label>FSSAI registration or licence number, if available<input name="registration_number" inputMode="numeric" pattern="[0-9]{14}" maxLength={14} /></label>
          <label>Registration or licence expiry, if applicable<input name="registration_expiry" type="date" /></label>
          <details>
            <summary>Set pickup and delivery options (optional)</summary>
            <FulfillmentFields />
          </details>
          <SubmitButton>Submit application</SubmitButton>
        </form>}
    </>}
  </main>;
}

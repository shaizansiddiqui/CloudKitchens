import { pageMetadata, publicPages } from "../seo";
import { Breadcrumbs } from "../breadcrumbs";
import Link from "next/link";
import { accountUrl } from "../auth/destination";
import { configured, catalogueAccess, supabase } from "../catalogue/data";
import { ApplicationForm } from "./application-form";

const statusLabels = { pending: "Awaiting review", approved: "Approved", rejected: "Not approved" };

export const metadata = pageMetadata("/partner");

export default async function PartnerPage() {
  const access = configured() ? await catalogueAccess() : null;
  const applications = access ? await supabase<{
    id: string; kitchen_id: string | null; kitchen: { suspended: boolean } | null; status: keyof typeof statusLabels; kitchen_name: string;
  }[]>(
    `/rest/v1/partner_applications?select=id,kitchen_id,kitchen:kitchens(suspended),status,kitchen_name&applicant_id=eq.${access.id}&order=submitted_at.desc`, access.token,
  ) : [];
  const pending = applications.some(application => application.status === "pending");

  return <main className="narrow-page">
    <Breadcrumbs items={[{ label: publicPages["/partner"][0], path: "/partner" }]} />
    <header className="marketplace-heading"><h1>Register a kitchen</h1>
      <p>Apply to list a cloud kitchen, home kitchen, mess or tiffin service near AMU.</p>
    </header>
    {!access ? <nav className="booking-actions" aria-label="Kitchen account">
      <Link className="primary-link" href={accountUrl("signup", "/partner")}>Create kitchen owner account</Link>
      <Link href={accountUrl("signin", "/partner")}>Kitchen owner sign-in</Link>
    </nav> : <>
      {access.role === "kitchen" && <nav className="booking-actions" aria-label="Manage your kitchen">
        <Link className="primary-link" href="/kitchen">Open kitchen dashboard</Link>
      </nav>}
      {applications.length > 0 && <section aria-labelledby="applications">
        <h2 id="applications">Your applications</h2>
        <ul className="card">{applications.map(application => <li key={application.id}>
          {application.kitchen_name} · {statusLabels[application.status]}
          {application.status === "approved" && application.kitchen_id && application.kitchen?.suspended === false && access.kitchens.includes(application.kitchen_id) &&
            <p><Link href={`/kitchen/offers/new?kitchen=${application.kitchen_id}`}>Add a meal for {application.kitchen_name}</Link></p>}
        </li>)}</ul>
      </section>}
      {access.role === "admin" ? <p><Link href="/admin/partners">Review kitchen applications</Link> from your admin account. Use a separate kitchen account to register a kitchen.</p>
        : pending ? <p className="notice" role="status">Your application is awaiting admin review. Return here to check its status and add meals after approval.</p>
        : <ApplicationForm />}
    </>}
  </main>;
}

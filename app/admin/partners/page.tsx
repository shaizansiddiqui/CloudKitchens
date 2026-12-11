import Link from "next/link";
import { Workspace } from "../../catalogue/workspace";
import { catalogueAccess, pickupDate, supabase, type Kitchen } from "../../catalogue/data";
import { publishPlan, removeKitchenContact, reviewPartner, saveFeatures, saveKitchenContact } from "../../market-actions";
import { type Plan } from "../../market-data";
import { FormFeedback, type FeedbackParams } from "../../market-views";
import { FulfillmentPreview } from "../../fulfillment/fields";
import type { KitchenOption } from "../../fulfillment/data";
import { SubmitButton } from "../../submit-button";

type Application = { fulfillment: KitchenOption[] | null; id: string; kitchen_name: string; locality: string; registration_number: string | null; registration_expiry: string | null; status: string };
type Audit = { id: number; action: string; resource_id: string | null; happened_at: string };

export default async function AdminPartners({ searchParams }: { searchParams: Promise<FeedbackParams> }) {
  const access = await catalogueAccess();
  const data = access?.admin ? await Promise.all([
    supabase<Application[]>("/rest/v1/partner_applications?select=id,kitchen_name,locality,registration_number,registration_expiry,status,fulfillment&order=submitted_at.desc", access.token),
    supabase<Plan[]>("/rest/v1/meal_plans?select=*&order=name", access.token),
    supabase<{ mode: string; list_meal_plans: boolean }[]>("/rest/v1/marketplace_features?select=mode,list_meal_plans", access.token),
    supabase<Audit[]>("/rest/v1/marketplace_audit?select=id,action,resource_id,happened_at&order=id.desc&limit=30", access.token),
    supabase<Kitchen[]>("/rest/v1/kitchens?select=id,name&order=name", access.token),
    supabase<{ kitchen_id: string; phone: string; whatsapp: boolean }[]>("/rest/v1/kitchen_contacts?select=kitchen_id,phone,whatsapp", access.token),
  ]) : null;
  return <Workspace admin title="Partners and marketplace features"><FormFeedback {...await searchParams} />
    {!access && <Link href="/sign-in?next=/admin/partners">Admin sign in</Link>}
    {access && !access.admin && <p>Marketplace admin access is required.</p>}
    {data && <><section><h2>Kitchen applications</h2>{!data[0].length && <p>No applications yet.</p>}
      <div className="market-grid">{[...data[0]].sort((a, b) => Number(b.status === "pending") - Number(a.status === "pending")).map(entry => <article className="card" key={entry.id}>
        <h3>{entry.kitchen_name}</h3><p>{entry.locality} · {entry.status}</p>
        <p>Registration: {entry.registration_number ?? "Not supplied"}{entry.registration_expiry && ` · expires ${entry.registration_expiry}`}</p>
        {entry.fulfillment && <FulfillmentPreview options={entry.fulfillment} admin />}
        {entry.status === "pending" && <div className="hero-actions">
          <form action={reviewPartner.bind(null, entry.id, true)}><SubmitButton>Approve</SubmitButton></form>
          <form action={reviewPartner.bind(null, entry.id, false)}><SubmitButton className="secondary-button">Reject</SubmitButton></form>
        </div>}
      </article>)}</div>
    </section>
    <section><h2>Operating mode</h2><form className="card" action={saveFeatures}>
      <label>Marketplace mode<select name="mode" defaultValue={data[2][0]?.mode}><option value="preorder">Managed preorders</option><option value="directory">Directory browsing</option></select></label>
      <label className="inline-check"><input type="checkbox" name="list_meal_plans" defaultChecked={data[2][0]?.list_meal_plans} /> Show published tiffin plans</label>
      <SubmitButton>Save settings</SubmitButton>
    </form></section>
    <section><h2>Public kitchen contacts</h2>
      {data[4].length > 0 && <form className="card" action={saveKitchenContact}>
        <label>Kitchen<select name="kitchen_id" required>{data[4].map(kitchen => <option key={kitchen.id} value={kitchen.id}>{kitchen.name}</option>)}</select></label>
        <label>Approved public mobile number, including 91<input name="phone" inputMode="tel" pattern="91[6-9][0-9]{9}" maxLength={12} required /></label>
        <label className="inline-check"><input type="checkbox" name="whatsapp" /> Enable WhatsApp link</label>
        <SubmitButton>Save public contact</SubmitButton>
      </form>}
      {data[5].length > 0 && <ul>{data[5].map(contact => <li key={contact.kitchen_id}>
        {data[4].find(kitchen => kitchen.id === contact.kitchen_id)?.name} · +{contact.phone}
        <form action={removeKitchenContact.bind(null, contact.kitchen_id)}><SubmitButton className="secondary-button">Remove public contact</SubmitButton></form>
      </li>)}</ul>}
    </section>
    <section><h2>Tiffin plans</h2>{!data[1].length && <p>No plans submitted.</p>}
      {data[1].map(plan => <article className="card" key={plan.id}><h3>{plan.name}</h3><p>{plan.meals} meals · {plan.cadence}</p><p>{plan.sample_menu}</p><p>{plan.fulfillment}</p><p>{plan.policy}</p>
        <form action={publishPlan.bind(null, plan.id, !plan.published)}><SubmitButton>{plan.published ? "Unpublish" : "Publish"}</SubmitButton></form>
      </article>)}
    </section>
    <section><h2>Recent audit events</h2>{data[3].length ? <ul>{data[3].map(event => <li key={event.id}>{pickupDate.format(new Date(event.happened_at))} IST · {event.action.replaceAll("_", " ")}</li>)}</ul> : <p>No events recorded.</p>}</section></>}
  </Workspace>;
}

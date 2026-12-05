import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { catalogueAccess, supabase } from "../../../catalogue/data";
import type { KitchenOption } from "../../../fulfillment/data";
import { FulfillmentFields } from "../../../fulfillment/fields";
import { saveKitchenFulfillment } from "../../../market-actions";
import { FormFeedback, type FeedbackParams } from "../../../market-views";
import { isOfferId } from "../../../meals/data";
import { SubmitButton } from "../../../submit-button";

export default async function KitchenFulfillment({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<FeedbackParams>;
}) {
  const { id } = await params;
  if (!isOfferId(id)) notFound();
  const access = await catalogueAccess();
  if (!access) redirect("/sign-in?next=" + encodeURIComponent("/kitchen/fulfillment/" + id));
  if (!access.kitchens.includes(id)) notFound();
  const [config] = await supabase<{ options: KitchenOption[] }[]>(
    `/rest/v1/kitchen_fulfillment?select=options&kitchen_id=eq.${id}`, access.token,
  );
  return <main className="narrow-page">
    <nav><Link href="/kitchen">Kitchen order queue</Link></nav>
    <h1>Fulfillment settings</h1>
    <p>Use local time for each service window. These settings apply on the meal’s service date.</p>
    <FormFeedback {...await searchParams} />
    <form className="card" action={saveKitchenFulfillment.bind(null, id)}>
      <FulfillmentFields options={config?.options} />
      <SubmitButton>Save fulfillment settings</SubmitButton>
    </form>
  </main>;
}

import { Breadcrumbs } from "../../breadcrumbs";
import { publicMetadata } from "../../seo";
import Link from "next/link";
import { notFound } from "next/navigation";
import { money } from "../../catalogue/data";
import { loadPlans } from "../../market-data";
import { isOfferId } from "../../meals/data";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const plans = isOfferId(id) ? await loadPlans() : null;
  const plan = plans?.find(item => item.id === id);
  if (!plan) return { title: "Tiffin plan unavailable", robots: { index: false } };
  return publicMetadata(`/tiffin/${plan.id}`, plan.name,
    `Compare the price, meal window and sample menu for ${plan.name}, a ${plan.cadence} tiffin plan near AMU.`);
}

export default async function PlanPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isOfferId(id)) notFound();
  const plans = await loadPlans();
  if (!plans) return <main><h1>Plan details unavailable</h1><Link href="/tiffin">Browse plans</Link></main>;
  const plan = plans.find(item => item.id === id);
  if (!plan) notFound();
  return <main><Breadcrumbs items={[{ label: "Tiffin plans", path: "/tiffin" }, { label: plan.name, path: `/tiffin/${plan.id}` }]} />
    <header className="marketplace-heading"><h1>{plan.name}</h1><p>{plan.meals} meals · {plan.cadence} · {money.format(plan.price_paise / 100)}</p></header>
    <dl className="card offer-details">
      <div><dt>Per meal</dt><dd>{money.format(plan.price_paise / plan.meals / 100)}</dd></div>
      <div><dt>Meal window</dt><dd>{plan.window_description}</dd></div>
      <div><dt>Sample menu</dt><dd>{plan.sample_menu}</dd></div>
      <div><dt>Fulfillment</dt><dd>{plan.fulfillment}</dd></div>
      <div><dt>Pause and cancellation</dt><dd>{plan.policy}</dd></div>
    </dl>
    <p>Online subscriptions are currently unavailable.</p>
    <Link href={`/kitchens/${plan.kitchen_id}`}>View kitchen</Link>
  </main>;
}

import Link from "next/link";
import { notFound } from "next/navigation";
import { money } from "../../catalogue/data";
import { loadPlans } from "../../market-data";
import { isOfferId } from "../../meals/data";

export default async function PlanPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isOfferId(id)) notFound();
  const plans = await loadPlans();
  if (!plans) return <main><h1>Plan details unavailable</h1><Link href="/tiffin">Browse plans</Link></main>;
  const plan = plans.find(item => item.id === id);
  if (!plan) notFound();
  return <main><nav aria-label="Tiffin navigation"><Link href="/tiffin">All plans</Link><Link href="/explore">Explore meals</Link></nav>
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

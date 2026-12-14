import Link from "next/link";
import { archiveMeal, duplicateMeal, publishMealToday, publishMealsToday, setMealSales } from "./actions";
import { AccessDenied, Workspace, WorkspaceNotice, workspaceAccess, workspaceKitchens } from "../../catalogue/workspace";
import { money, pickupTime, supabase } from "../../catalogue/data";
import { SubmitButton } from "../../submit-button";

export const dynamic = "force-dynamic";

type MasterMeal = {
  id: string; kitchen_id: string; name: string; portion: string; course: string; vegetarian: boolean;
  photo_url: string | null; approval_status: "draft" | "pending" | "approved" | "rejected" | "suspended" | "archived";
  rejection_reason: string | null; pending_revision: unknown;
  default_price_paise: number | null; default_fee_paise: number; default_capacity: number;
  default_pickup_location: string; default_pickup_start: string; default_pickup_end: string; default_booking_cutoff: string;
};
type DayOffer = {
  id: string; meal_id: string; service_date: string; status: string; sales_paused: boolean;
  pickup_starts_at: string; pickup_ends_at: string; booking_cutoff_at: string; booking_opens_at: string | null;
  price_paise: number | null; fee_paise: number; capacity: number; servings_remaining: number;
};

const approvalLabel: Record<MasterMeal["approval_status"], string> = {
  draft: "Draft", pending: "Pending approval", approved: "Approved", rejected: "Rejected", suspended: "Suspended", archived: "Archived",
};

function todayIst() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}
function dayStatus(offer: DayOffer | undefined, now: number) {
  if (!offer || offer.status !== "published") return { key: "not_published", label: "Not published today" };
  if (Date.parse(offer.pickup_ends_at) <= now) return { key: "expired", label: "Expired" };
  if (offer.sales_paused) return { key: "paused", label: "Paused" };
  if (offer.servings_remaining <= 0) return { key: "sold_out", label: "Sold out" };
  if (offer.booking_opens_at && Date.parse(offer.booking_opens_at) > now) return { key: "scheduled", label: "Scheduled" };
  if (Date.parse(offer.booking_cutoff_at) <= now) return { key: "closed", label: "Cutoff passed" };
  return { key: "live", label: "Live today" };
}

export default async function KitchenMealsPage({ searchParams }: {
  searchParams: Promise<{ kitchen?: string; status?: string; notice?: string; error?: string }>;
}) {
  const access = await workspaceAccess(false);
  if (!access) return <AccessDenied />;
  const { kitchen, status, notice, error } = await searchParams;
  const kitchens = (await workspaceKitchens(access)).filter(entry => !entry.suspended);
  const selected = kitchens.find(entry => entry.id === kitchen) ?? kitchens[0];
  const today = todayIst();
  const [meals, todays] = selected ? await Promise.all([
    supabase<MasterMeal[]>(`/rest/v1/meals?select=id,kitchen_id,name,portion,course,vegetarian,photo_url,approval_status,rejection_reason,pending_revision,default_price_paise,default_fee_paise,default_capacity,default_pickup_location,default_pickup_start,default_pickup_end,default_booking_cutoff&kitchen_id=eq.${selected.id}&order=name`, access.token),
    supabase<DayOffer[]>(`/rest/v1/daily_offers?select=id,meal_id,service_date,status,sales_paused,pickup_starts_at,pickup_ends_at,booking_cutoff_at,booking_opens_at,price_paise,fee_paise,capacity,servings_remaining&kitchen_id=eq.${selected.id}&service_date=eq.${today}`, access.token),
  ]).catch(() => [null, null] as const) : [[], []];
  if (!meals || !todays) return <Workspace title="My Meals"><WorkspaceNotice error="Meals could not be loaded. Refresh to try again." /></Workspace>;

  // eslint-disable-next-line react-hooks/purity -- server render timestamp for status labels
  const now = Date.now();
  const todayByMeal = new Map(todays.map(offer => [offer.meal_id, offer]));
  const counts = {
    approved: meals.filter(m => m.approval_status === "approved").length,
    live: meals.filter(m => ["live", "scheduled"].includes(dayStatus(todayByMeal.get(m.id), now).key)).length,
    scheduled: meals.filter(m => dayStatus(todayByMeal.get(m.id), now).key === "scheduled").length,
    pending: meals.filter(m => m.approval_status === "pending" || m.pending_revision).length,
  };
  const visible = meals.filter(meal => {
    const ds = dayStatus(todayByMeal.get(meal.id), now).key;
    if (status === "approved") return meal.approval_status === "approved";
    if (status === "live") return ds === "live" || ds === "scheduled" || ds === "paused" || ds === "sold_out";
    if (status === "pending") return meal.approval_status === "pending" || meal.approval_status === "draft" || meal.approval_status === "rejected" || Boolean(meal.pending_revision);
    return meal.approval_status !== "archived";
  });
  const publishableIds = visible.filter(m => m.approval_status === "approved").map(m => m.id);

  return (
    <Workspace title="My Meals" action={selected && <Link className="primary-link" href={`/kitchen/meals/new?kitchen=${selected.id}`}>Add meal</Link>}>
      <WorkspaceNotice notice={notice} error={error} />
      {kitchens.length > 1 && <form className="kitchen-selector" action="/kitchen/meals">
        <label>Kitchen<select name="kitchen" defaultValue={selected?.id}>{kitchens.map(k => <option key={k.id} value={k.id}>{k.name}</option>)}</select></label>
        <button>Switch</button>
      </form>}
      {selected && <p className="catalogue-helper">Create a meal once. After admin approval, publish it each day with one click.</p>}

      <div className="cards">
        <article className="card"><p className="stat-value">{counts.approved}</p><p>Approved meals</p></article>
        <article className="card"><p className="stat-value">{counts.live}</p><p>Live or scheduled today</p></article>
        <article className="card"><p className="stat-value">{counts.scheduled}</p><p>Scheduled today</p></article>
        <article className="card"><p className="stat-value">{counts.pending}</p><p>Need attention / approval</p></article>
      </div>

      <nav className="marketplace-links" aria-label="Meal filters">
        {[ ["", "All meals"], ["approved", "Approved"], ["live", "Live today"], ["pending", "Pending approval"] ].map(([value, label]) => (
          <Link key={value} href={`/kitchen/meals?${new URLSearchParams({ ...(selected ? { kitchen: selected.id } : {}), ...(value ? { status: value } : {}) })}`} aria-current={(status ?? "") === value ? "page" : undefined}>{label}</Link>
        ))}
      </nav>

      {publishableIds.length > 0 && <form action={publishMealsToday.bind(null, publishableIds)}>
        <SubmitButton className="secondary-button">Make all approved meals live today</SubmitButton>
      </form>}

      {visible.length === 0 ? <p className="catalogue-empty">No meals in this view yet. Add a meal once, then publish it daily from here.</p>
        : <div className="catalogue-offer-list">{visible.map(meal => {
          const offer = todayByMeal.get(meal.id);
          const ds = dayStatus(offer, now);
          const ordered = offer ? offer.capacity - offer.servings_remaining : 0;
          return (
            <article key={meal.id} className="catalogue-offer">
              <div className="catalogue-offer-content">
                <div className="catalogue-offer-heading">
                  <div>
                    <p className="catalogue-eyebrow">{meal.course}{meal.vegetarian ? " · vegetarian" : ""}</p>
                    <h3>{meal.name}</h3>
                    <p>{meal.portion}</p>
                  </div>
                  <div>
                    <span className={`catalogue-status status-${meal.approval_status === "approved" ? "published" : meal.approval_status === "pending" ? "pending" : "draft"}`}>{approvalLabel[meal.approval_status]}</span>{" "}
                    <span className={`catalogue-status ${ds.key === "live" ? "status-published" : ds.key === "scheduled" ? "status-pending" : "status-draft"}`}>{ds.label}</span>
                  </div>
                </div>
                <dl className="offer-details">
                  <div><dt>Saved price</dt><dd>{meal.default_price_paise === null ? "Not set" : `${money.format((meal.default_price_paise + (meal.default_fee_paise ?? 0)) / 100)} total`}</dd></div>
                  <div><dt>Default quantity</dt><dd>{meal.default_capacity || "Not set"}</dd></div>
                  <div><dt>Saved pickup</dt><dd>{meal.default_pickup_start.slice(0,5)}–{meal.default_pickup_end.slice(0,5)} IST · cutoff {meal.default_booking_cutoff.slice(0,5)}</dd></div>
                  <div><dt>Pickup point</dt><dd>{meal.default_pickup_location || "Not set"}</dd></div>
                  {offer && <div><dt>Today</dt><dd>{money.format(((offer.price_paise ?? 0) + offer.fee_paise) / 100)} · {offer.capacity} published · {ordered} ordered · {offer.servings_remaining} left</dd></div>}
                  {offer && <div><dt>Today window</dt><dd>{pickupTime.formatRange(new Date(offer.pickup_starts_at), new Date(offer.pickup_ends_at))} IST · cutoff {pickupTime.format(new Date(offer.booking_cutoff_at))}</dd></div>}
                </dl>
                {meal.rejection_reason && <p className="notice notice-error" role="status">Admin note: {meal.rejection_reason}</p>}
                {meal.pending_revision ? <p className="notice" role="status">Saved changes are waiting for admin review. Your current approved details stay live.</p> : null}
                <div className="catalogue-offer-actions">
                  {meal.approval_status === "approved" && (ds.key === "not_published" || ds.key === "expired" || ds.key === "closed") && (
                    <form action={publishMealToday.bind(null, meal.id)}><SubmitButton>Make Live Today</SubmitButton></form>
                  )}
                  {meal.approval_status === "approved" && <Link className="secondary-button" href={`/kitchen/meals/${meal.id}/publish`}>Customize today</Link>}
                  {offer && offer.status === "published" && !offer.sales_paused && (ds.key === "live" || ds.key === "scheduled" || ds.key === "sold_out") && (
                    <form action={setMealSales.bind(null, offer.id, true)}><SubmitButton className="secondary-button">Stop selling</SubmitButton></form>
                  )}
                  {offer && offer.status === "published" && offer.sales_paused && Date.parse(offer.booking_cutoff_at) > now && (
                    <form action={setMealSales.bind(null, offer.id, false)}><SubmitButton>Resume selling</SubmitButton></form>
                  )}
                  <Link className="secondary-button" href={`/kitchen/meals/${meal.id}/edit`}>Edit details</Link>
                  <details><summary>More</summary>
                    <div className="booking-actions">
                      <form action={duplicateMeal.bind(null, meal.id)}><SubmitButton className="secondary-button">Duplicate meal</SubmitButton></form>
                      <form action={archiveMeal.bind(null, meal.id)}><SubmitButton className="secondary-button">Archive meal</SubmitButton></form>
                      {offer && <Link href={`/kitchen/offers/${offer.id}/edit`}>Advanced today settings</Link>}
                    </div>
                  </details>
                </div>
              </div>
            </article>
          );
        })}</div>}
    </Workspace>
  );
}

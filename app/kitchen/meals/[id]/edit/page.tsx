import { notFound } from "next/navigation";
import { AccessDenied, Workspace, WorkspaceNotice, workspaceAccess, workspaceKitchens } from "../../../../catalogue/workspace";
import { MealForm } from "../../meal-form";
import { loadKitchenFulfillment } from "../../../../fulfillment/options";
import { supabase } from "../../../../catalogue/data";
import { isOfferId } from "../../../../meals/data";

export const dynamic = "force-dynamic";

export default async function EditMealPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; notice?: string }>;
}) {
  const access = await workspaceAccess(false);
  if (!access) return <AccessDenied />;
  const { id } = await params;
  const { error, notice } = await searchParams;
  if (!isOfferId(id)) notFound();
  type MealRow = { id: string; kitchen_id: string; name: string; contents: string; portion: string; description: string | null; dietary_notes: string | null; allergen_notes: string | null; vegetarian: boolean; course: string; photo_url: string | null; approval_status: string; default_price_paise: number | null; compare_at_paise: number | null; default_fee_paise: number; default_capacity: number; default_pickup_location: string; default_pickup_start: string; default_pickup_end: string; default_booking_cutoff: string; default_booking_opens: string | null; default_fulfillment_kinds: string[] | null };
  const [meal] = await supabase<MealRow[]>(`/rest/v1/meals?select=id,kitchen_id,name,contents,portion,description,dietary_notes,allergen_notes,vegetarian,course,photo_url,approval_status,default_price_paise,compare_at_paise,default_fee_paise,default_capacity,default_pickup_location,default_pickup_start,default_pickup_end,default_booking_cutoff,default_booking_opens,default_fulfillment_kinds&id=eq.${id}&limit=1`, access.token);
  if (!meal) notFound();
  const kitchens = (await workspaceKitchens(access)).filter(entry => !entry.suspended);
  const kitchen = kitchens.find(entry => entry.id === meal.kitchen_id) ?? kitchens[0];
  if (!kitchen) return <AccessDenied />;
  const fulfillment = await loadKitchenFulfillment(kitchen.id, access.token).catch(() => []);
  return (
    <Workspace title="Edit meal">
      <WorkspaceNotice error={error} notice={notice} />
      <p className="catalogue-helper">Editing a meal changes the saved defaults. If the meal is already approved, content/photo changes may be sent for admin review while your current live details stay unchanged.</p>
      <MealForm kitchen={kitchen} kitchens={kitchens} fulfillment={fulfillment} meal={meal} />
    </Workspace>
  );
}

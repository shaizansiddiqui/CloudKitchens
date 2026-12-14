import { notFound } from "next/navigation";
import { AccessDenied, Workspace, WorkspaceNotice, workspaceAccess } from "../../../../catalogue/workspace";
import { supabase } from "../../../../catalogue/data";
import { isOfferId } from "../../../../meals/data";
import { PublishTodayForm } from "./publish-form";

export const dynamic = "force-dynamic";

export default async function PublishMealTodayPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; notice?: string }>;
}) {
  const access = await workspaceAccess(false);
  if (!access) return <AccessDenied />;
  const { id } = await params;
  const { error, notice } = await searchParams;
  if (!isOfferId(id)) notFound();
  type PublishMeal = { id: string; kitchen_id: string; name: string; approval_status: string; default_price_paise: number | null; default_fee_paise: number; default_capacity: number; default_pickup_location: string; default_pickup_start: string; default_pickup_end: string; default_booking_cutoff: string; default_booking_opens: string | null; default_fulfillment_kinds: string[] | null };
  const [meal] = await supabase<PublishMeal[]>(`/rest/v1/meals?select=id,kitchen_id,name,approval_status,default_price_paise,default_fee_paise,default_capacity,default_pickup_location,default_pickup_start,default_pickup_end,default_booking_cutoff,default_booking_opens,default_fulfillment_kinds&id=eq.${id}&limit=1`, access.token);
  if (!meal) notFound();
  return (
    <Workspace title="Customize today">
      <WorkspaceNotice error={error} notice={notice} />
      <p className="catalogue-helper">These changes apply to today only unless you choose to save them as your default settings.</p>
      <PublishTodayForm meal={meal} />
    </Workspace>
  );
}

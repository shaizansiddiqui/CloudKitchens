import Link from "next/link";
import type { ReactNode } from "react";
import { WorkspaceNav } from "./workspace-nav";
import { catalogueAccess, configured, offerSelect, supabase, type Kitchen, type Meal, type Offer } from "./data";

export const offerStatus = { draft: "Draft", pending: "Pending approval", published: "Published", hidden: "Hidden" };

export async function workspaceAccess(admin: boolean) {
  if (!configured()) return null;
  const access = await catalogueAccess();
  return access && (access.admin || (!admin && access.kitchens.length)) ? access : null;
}

type Access = NonNullable<Awaited<ReturnType<typeof workspaceAccess>>>;

function kitchenScope(access: Access, column = "kitchen_id") {
  return access.admin ? "" : `&${column}=in.(${access.kitchens.join(",")})`;
}

export function workspaceOffers(access: Access, filter = "") {
  return supabase<Offer[]>(`/rest/v1/daily_offers?select=${offerSelect}&order=service_date.desc,pickup_starts_at,id${kitchenScope(access)}${filter}`, access.token);
}

export async function workspaceOffer(access: Access, id: string) {
  const now = Date.now();
  const [offer] = await workspaceOffers(access, `&id=eq.${id}`);
  return { offer, now };
}

export function workspaceKitchens(access: Access) {
  return supabase<Kitchen[]>(`/rest/v1/kitchens?select=id,name,locality,suspended&order=name${kitchenScope(access, "id")}`, access.token);
}

export function workspaceMeals(access: Access, kitchen: string) {
  return supabase<Meal[]>(`/rest/v1/meals?select=id,name,contents,portion,dietary_notes,allergen_notes&order=name&kitchen_id=eq.${kitchen}`, access.token);
}

export function Workspace({ admin = false, title, action, children }: {
  admin?: boolean; title: string; action?: ReactNode; children: ReactNode;
}) {
  return (
    <main className="workspace">
      <WorkspaceNav admin={admin} />
      <div>
        <header className="workspace-heading"><h1>{title}</h1>{action}</header>
        {children}
      </div>
    </main>
  );
}

export function AccessDenied({ admin = false }: { admin?: boolean }) {
  return <Workspace admin={admin} title="Access denied"><p>Sign in with an authorized account to open this workspace.</p><Link href="/catalogue">Staff and admin sign-in</Link></Workspace>;
}

export function StatusChip({ status }: { status: Offer["status"] }) {
  return <span className={`status-chip status-${status}`}>{offerStatus[status]}</span>;
}

export function WorkspaceNotice({ error, notice }: { error?: string; notice?: string }) {
  return <>{error && <p className="notice notice-error" role="alert">{error}</p>}{notice && <p className="notice" role="status">{notice}</p>}</>;
}

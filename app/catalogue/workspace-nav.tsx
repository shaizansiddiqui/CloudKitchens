"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const adminLinks = [
  ["/admin", "Overview"],
  ["/admin/meals", "Meal approvals"],
  ["/admin/offers", "Offer approvals"],
  ["/admin/partners", "Partners and features"],
  ["/admin/payments", "Bills and payments"],
  ["/admin/pilot", "Pilot results"],
] as const;

const kitchenLinks = [
  ["/kitchen", "Order queue"],
  ["/kitchen/meals", "My Meals"],
  ["/kitchen/offers", "Daily offers"],
  ["/catalogue", "Meal catalogue"],
  ["/kitchen/plans", "Tiffin plans"],
] as const;

export function WorkspaceNav({ admin }: { admin: boolean }) {
  const pathname = usePathname();
  const links = admin ? adminLinks : kitchenLinks;
  const active = [...links].reverse().find(([href]) => pathname === href || (href !== links[0][0] && pathname.startsWith(href + "/")));
  return (
    <nav className="workspace-nav" aria-label={admin ? "Admin workspace" : "Kitchen workspace"}>
      {links.map(([href, label]) => <Link key={href} href={href} aria-current={href === active?.[0] ? "page" : undefined}>{label}</Link>)}
    </nav>
  );
}

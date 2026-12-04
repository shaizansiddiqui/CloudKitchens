"use client";

import Link from "next/link";
import { InterfaceIcon } from "./interface-icon";
import { usePathname } from "next/navigation";
import { useRef, type ReactNode } from "react";

const destinations = [
  ["/", "Home", "home"],
  ["/explore", "Explore", "search"],
  ["/bookings", "Orders", "orders"],
  ["/favourites", "Favourites", "heart"],
  ["/profile", "Profile", "profile"],
] as const;

const sections = [
  ["/explore", "Meals", ["/meals", "/offers"]],
  ["/kitchens", "Kitchens", []],
  ["/tiffin", "Tiffin Plans", []],
  ["/about", "Tehzeeb & Story", []],
] as const;

function isSection(pathname: string, href: string) {
  return pathname === href || (href !== "/" && pathname.startsWith(href + "/"));
}

export function SectionLink({ href, children, className }: {
  href: string;
  children: ReactNode;
  className?: string;
}) {
  const pathname = usePathname();
  const aliases = sections.find(([route]) => route === href)?.[2] ?? (href === "/cart" ? ["/checkout"] : []);
  const current = pathname === href ? "page" : [href, ...aliases].some(route => isSection(pathname, route)) ? "location" : undefined;
  return <Link href={href} className={className} aria-current={current}>{children}</Link>;
}

export function CampusNav() {
  return (
    <nav aria-label="Main navigation" className="campus-nav">
      {sections.map(([href, title]) => <SectionLink key={href} href={href}>{title}</SectionLink>)}
      <SectionLink href="/bookings">Orders</SectionLink>
      <SectionLink href="/favourites">Favourites</SectionLink>
    </nav>
  );
}

export function MobileMarketNav() {
  return (
    <nav className="mobile-market-nav" aria-label="Mobile navigation">
      {destinations.map(([href, label, icon]) => <SectionLink key={href} href={href}><InterfaceIcon name={icon} />{label}</SectionLink>)}
    </nav>
  );
}

export function MobileMenu({ children }: { children: ReactNode }) {
  const details = useRef<HTMLDetailsElement>(null);
  return (
    <details className="site-menu" ref={details} onKeyDown={event => {
      if (event.key === "Escape" && details.current?.open) {
        details.current.open = false;
        details.current.querySelector("summary")?.focus();
      }
    }}>
      <summary>Menu</summary>
      <nav aria-label="More pages" onClick={event => {
        if (event.target instanceof Element && event.target.closest("a") && details.current) {
          details.current.open = false;
        }
      }}>{children}</nav>
    </details>
  );
}

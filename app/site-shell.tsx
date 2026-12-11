import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { InterfaceIcon } from "./interface-icon";
import { catalogueAccess } from "./catalogue/data";
import { signOut } from "./catalogue/actions";
import { brand } from "./marketplace";
import { SubmitButton } from "./submit-button";
import { CampusNav, MobileMarketNav, MobileMenu, SectionLink } from "./mobile-navigation";

function HomefinWordmark() {
  return (
    <Link href="/" className="wordmark">
      <span className="brand-tile">
        <Image src="/brand/chef-mark.webp" width={52} height={52} alt="" unoptimized />
      </span>
      <span>{brand.name}</span>
    </Link>
  );
}

function SiteHeaderFrame({ account, menuAccount }: { account: ReactNode; menuAccount?: ReactNode }) {
  const pages = <>
    <SectionLink href="/">Home</SectionLink>
    <SectionLink href="/explore">Meals</SectionLink>
    <SectionLink href="/kitchens">Kitchens</SectionLink>
    <SectionLink href="/tiffin">Tiffin Plans</SectionLink>
    <SectionLink href="/how-it-works">How pickup works</SectionLink>
    <SectionLink href="/partner">Become a partner</SectionLink>
  </>;
  return (
    <>
      <header className="site-header">
        <div className="site-container site-header-inner">
          <HomefinWordmark />
          <CampusNav />
          <div className="site-account">
            <SectionLink className="cart-link" href="/cart"><InterfaceIcon name="bag" />Cart</SectionLink>
            {account}
          </div>
          <MobileMenu>{pages}<SectionLink href="/bookings">My bookings</SectionLink><SectionLink href="/favourites">Favourites</SectionLink>{menuAccount}</MobileMenu>
        </div>
      </header>
      <MobileMarketNav />
    </>
  );
}

export async function SiteHeader() {
  const access = await catalogueAccess().catch(() => null);
  const account = <>
    <SectionLink className="account-link" href={access ? "/profile" : "/sign-in"}>{access ? "Profile" : "Sign in"}</SectionLink>
    {access?.role === "admin" && <Link href="/admin">Admin</Link>}
    {access?.role === "kitchen" && <Link href="/kitchen">Kitchen dashboard</Link>}
    {access && <form action={signOut}><SubmitButton className="secondary-button">Sign out</SubmitButton></form>}
  </>;
  return <SiteHeaderFrame account={account} menuAccount={account} />;
}

export function SiteHeaderLoading() {
  return <SiteHeaderFrame account={<span className="header-account-skeleton" aria-hidden="true" />} />;
}

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="site-container site-footer-inner">
        <div><HomefinWordmark /><p>Home-style meals near {brand.location}.</p><p className="campus-footer-urdu" lang="ur">علی گڑھ کی تہذیب، گھر کا کھانا</p></div>
        <nav className="site-footer-links" aria-label="Footer navigation">
          <div><strong>Campus</strong><Link href="/about">About</Link><Link href="/how-it-works">How it works</Link><Link href="/partner">Kitchen partnership</Link></div>
          <div><strong>Your meals</strong><Link href="/explore">Explore meals</Link><Link href="/kitchens">Explore kitchens</Link><Link href="/tiffin">Tiffin plans</Link><Link href="/bookings">Orders</Link><Link href="/favourites">Favourites</Link></div>
          <div><strong>Support</strong><Link href="/help">Help &amp; support</Link><Link href="/help#contact">Contact us</Link><Link href="/food-safety">Food safety</Link><Link href="/cancellations">Cancellations</Link></div>
          <div><strong>Policies</strong><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link></div>
        </nav>
      </div>
    </footer>
  );
}

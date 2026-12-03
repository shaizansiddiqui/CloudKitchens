import Image from "next/image";
import Link from "next/link";
import { InterfaceIcon } from "./interface-icon";
import { catalogueAccess } from "./catalogue/data";
import { signOut } from "./catalogue/actions";
import { brand } from "./marketplace";
import { SubmitButton } from "./submit-button";
import { CampusNav, MobileMarketNav, MobileMenu, SectionLink } from "./mobile-navigation";

export async function SiteHeader() {
  const access = await catalogueAccess().catch(() => null);
  const pages = <>
    <SectionLink href="/">Home</SectionLink>
    <SectionLink href="/explore">Meals</SectionLink>
    <SectionLink href="/kitchens">Kitchens</SectionLink>
    <SectionLink href="/tiffin">Tiffin Plans</SectionLink>
    <SectionLink href="/how-it-works">How pickup works</SectionLink>
    <SectionLink href="/partner">Become a partner</SectionLink>
  </>;
  const account = <>
    <SectionLink href={access ? "/profile" : "/sign-in"}>{access ? "Profile" : "Sign in"}</SectionLink>
    {access?.admin && <Link href="/admin">Admin</Link>}
    {!!access?.kitchens.length && <Link href="/kitchen">Kitchen dashboard</Link>}
    {access && <form action={signOut}><SubmitButton className="secondary-button">Sign out</SubmitButton></form>}
  </>;
  return (
    <>
      <header className="site-header">
        <div className="site-container site-header-inner">
          <Link href="/" className="wordmark"><span><Image className="brand-logo" src="/brand/homefin-horizontal.svg" width={228} height={70} alt={brand.name} unoptimized /><small className="campus-wordmark-urdu" lang="ur">علی گڑھ کی تہذیب، گھر کا ذائقہ</small></span><small className="campus-edition">Aligarh Campus Edition</small></Link>
          <CampusNav />
          <div className="site-account">
            <SectionLink className="cart-link" href="/cart"><InterfaceIcon name="bag" />Cart</SectionLink>
            {account}
          </div>
          <MobileMenu>{pages}<SectionLink href="/bookings">My bookings</SectionLink><SectionLink href="/favourites">Favourites</SectionLink>{account}</MobileMenu>
        </div>
      </header>
      <MobileMarketNav />
    </>
  );
}

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="site-container site-footer-inner">
        <div><Link href="/" className="wordmark"><Image className="brand-logo" src="/brand/homefin-horizontal.svg" width={228} height={70} alt={brand.name} unoptimized /></Link><p>Home-style meals near {brand.location}.</p><p className="campus-footer-urdu" lang="ur">علی گڑھ کی تہذیب، گھر کا کھانا</p></div>
        <nav className="site-footer-links" aria-label="Footer navigation">
          <div><strong>Campus</strong><Link href="/about">About</Link><Link href="/how-it-works">How it works</Link><Link href="/partner">Kitchen partnership</Link></div>
          <div><strong>Your meals</strong><Link href="/explore">Explore meals</Link><Link href="/tiffin">Tiffin plans</Link><Link href="/bookings">Orders</Link><Link href="/favourites">Favourites</Link></div>
          <div><strong>Support</strong><Link href="/help">Help &amp; support</Link><Link href="/food-safety">Food safety</Link><Link href="/cancellations">Cancellations</Link></div>
          <div><strong>Policies</strong><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link></div>
        </nav>
      </div>
    </footer>
  );
}

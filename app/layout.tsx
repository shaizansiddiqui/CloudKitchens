import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { SiteFooter, SiteHeader, SiteHeaderLoading } from "./site-shell";
import "./globals.css";
import "./interface.css";
import "./campus.css";
import "./page-skeleton.css";
import "./alignment.css";
import "./catalogue/catalogue.css";
import { CustomerLocationProvider } from "./kitchens/customer-location";
import { siteOrigin } from "./seo";
import { brand } from "./marketplace";

const origin = siteOrigin();

export const metadata: Metadata = {
  metadataBase: origin ? new URL(origin) : undefined,
  ...(!origin && process.env.VERCEL && { robots: { index: false } }),
  title: { default: brand.name, template: `%s | ${brand.name}` },
  description: "Home-style meal pickup for AMU students in Aligarh.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preload" href="/fonts/dm-sans-latin.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
      </head>
      <body>
        <a className="skip-link" href="#page-content">Skip to content</a>
        <CustomerLocationProvider>
          <Suspense fallback={<SiteHeaderLoading />}><SiteHeader /></Suspense>
          <div className="site-content" id="page-content" tabIndex={-1}>{children}</div>
          <SiteFooter />
        </CustomerLocationProvider>
      </body>
    </html>
  );
}

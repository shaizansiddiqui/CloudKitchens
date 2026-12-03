import type { Metadata } from "next";
import type { ReactNode } from "react";
import { SiteFooter, SiteHeader } from "./site-shell";
import "./globals.css";
import "./interface.css";
import "./campus.css";
import { CustomerLocationProvider } from "./kitchens/customer-location";
import { brand } from "./marketplace";

export const metadata: Metadata = {
  title: { default: brand.name, template: `%s | ${brand.name}` },
  description: "Home-style meal pickup for AMU students in Aligarh.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a className="skip-link" href="#page-content">Skip to content</a>
        <CustomerLocationProvider>
          <SiteHeader />
          <div className="site-content" id="page-content" tabIndex={-1}>{children}</div>
          <SiteFooter />
        </CustomerLocationProvider>
      </body>
    </html>
  );
}

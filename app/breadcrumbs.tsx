import Link from "next/link";
import { siteOrigin } from "./seo";

type Crumb = { label: string; path: string; href?: string };

export function StructuredData({ value }: { value: object }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{
    __html: JSON.stringify(value).replace(/</g, "\\u003c"),
  }} />;
}

export function Breadcrumbs({ items }: { items: Crumb[] }) {
  const trail = [{ label: "Home", path: "/" }, ...items];
  const origin = siteOrigin();
  return (
    <nav className="breadcrumbs" aria-label="Breadcrumb">
      <ol>
        {trail.map(({ label, path, href }, index) => (
          <li key={path}>{index === trail.length - 1
            ? <span aria-current="page">{label}</span>
            : <Link href={href ?? path}>{label}</Link>}</li>
        ))}
      </ol>
      {origin && <StructuredData value={{
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        itemListElement: trail.map(({ path, label }, index) => ({
          "@type": "ListItem", position: index + 1, name: label, item: new URL(path, origin).href,
        })),
      }} />}
    </nav>
  );
}

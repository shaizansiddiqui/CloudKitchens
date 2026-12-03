import Link from "next/link";
import { notFound } from "next/navigation";
import { brand } from "../marketplace";

const pages = {
  about: { title: `About ${brand.name}`, text: `${brand.name} helps students near AMU discover home-style meals and request pickup from local kitchens.` },
  privacy: { title: "Privacy", text: "Account information supports sign-in. Pickup names and booking details are shared with assigned kitchen staff to fulfill orders. Marketplace admins can review bookings and support cases. Saved addresses are private to your account. If you allow location access, Homefin uses your device location in your browser to order nearby pickup areas. Homefin does not send or store your device coordinates." },
  terms: { title: "Preorder terms", text: "A preorder is a request until the kitchen confirms it. Check the price, handoff point and pickup window before submitting. Use the order details page to check the latest status." },
  cancellations: { title: "Cancellations and payment support", text: "Cancel a pending request from the order details page while it is active. Confirmed orders can be cancelled online before the displayed cutoff. For payment or pickup issues, contact support from that order." },
  "food-safety": { title: "Food safety information", text: "Check the ingredients and allergen information on each meal. If details are missing and you have an allergy, confirm with the kitchen before ordering. Use order support to report an issue." },
};

export default async function InfoPage({ params }: { params: Promise<{ info: string }> }) {
  const { info } = await params;
  if (!Object.hasOwn(pages, info)) notFound();
  const page = pages[info as keyof typeof pages];
  return <main className="narrow-page"><h1>{page.title}</h1><p>{page.text}</p>
    <p><Link href="/help">Help and support</Link></p>
    {info === "food-safety" && <p><a href="https://foscos.fssai.gov.in/">FSSAI licensing and registration</a></p>}
  </main>;
}

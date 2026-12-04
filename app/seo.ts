import type { Metadata } from "next";

export const publicPages = {
  "/": ["Home-style meals near AMU", "Find home-style dinners and tiffin plans from local kitchens near Aligarh Muslim University. Compare menus, prices and campus pickup points."],
  "/explore": ["Explore meals", "Browse home-style dinners near AMU. Compare prices, ingredients, dietary information and pickup times from local Aligarh kitchens."],
  "/kitchens": ["Explore kitchens", "Find local kitchens serving home-style meals near AMU and browse their upcoming menus and pickup areas."],
  "/tiffin": ["Tiffin plans", "Compare daily, weekly and monthly tiffin plans near AMU by price, sample menu and meal window."],
  "/how-it-works": ["How pickup works", "Learn how to choose a dinner, request a pickup slot, check kitchen confirmation and collect your meal near AMU."],
  "/partner": ["Register a kitchen", "Apply to list your Aligarh home kitchen, mess or tiffin service on Homefin and reach students near AMU."],
  "/help": ["Help and support", "Get Homefin support for meal pickups, booking confirmations, cancellations and account access."],
  "/about": ["About Homefin", "Meet the Homefin team behind the marketplace for home-style meals and local kitchen pickup near AMU in Aligarh."],
  "/privacy": ["Privacy", "Learn how Homefin uses account, booking and location information when you browse meals and request pickup."],
  "/terms": ["Preorder terms", "Read Homefin’s preorder terms for kitchen confirmation, pickup windows and checking your order status."],
  "/cancellations": ["Cancellations and payment support", "Find out when you can cancel a Homefin meal booking and how to get help with payment or pickup issues."],
  "/food-safety": ["Food safety information", "Find ingredient and allergen details, check kitchen registration information and report a food safety issue on Homefin."],
} as const;

export type PublicPath = keyof typeof publicPages;

export function siteOrigin() {
  const origin = process.env.SITE_URL;
  return origin ? new URL(origin).origin : null;
}

export function publicMetadata(path: string, title: string, description: string): Metadata {
  const origin = siteOrigin();
  return { title, description, ...(origin && { alternates: { canonical: new URL(path, origin).href } }) };
}

export function pageMetadata(path: PublicPath): Metadata {
  const [title, description] = publicPages[path];
  return publicMetadata(path, title, description);
}

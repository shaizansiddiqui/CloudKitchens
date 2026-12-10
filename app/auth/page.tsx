import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AccountScreen, type AccountParams } from "./account-screen";
import { accountUrl, authDestination } from "./destination";

export const metadata: Metadata = { title: "Account" };

export default async function AccountPage({ searchParams }: { searchParams: Promise<AccountParams> }) {
  const params = await searchParams;
  if (params.mode === "phone" || params.mode === "phone-signup") {
    redirect(accountUrl(params.mode === "phone" ? "signin" : "signup", authDestination(params.next, "/explore")));
  }
  return <AccountScreen params={params} />;
}

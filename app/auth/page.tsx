import type { Metadata } from "next";
import { AccountScreen, type AccountParams } from "./account-screen";

export const metadata: Metadata = { title: "Account" };

export default async function AccountPage({ searchParams }: { searchParams: Promise<AccountParams> }) {
  return <AccountScreen params={await searchParams} />;
}

import type { Metadata } from "next";
import { AccountScreen, type AccountParams } from "../auth/account-screen";

export const metadata: Metadata = { title: "Sign in" };

export default async function SignInPage({ searchParams }: { searchParams: Promise<AccountParams> }) {
  return <AccountScreen params={{ ...await searchParams, mode: "signin" }} />;
}

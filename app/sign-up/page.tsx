import type { Metadata } from "next";
import { AccountScreen, type AccountParams } from "../auth/account-screen";

export const metadata: Metadata = { title: "Sign up" };

export default async function SignUpPage({ searchParams }: { searchParams: Promise<AccountParams> }) {
  return <AccountScreen params={{ ...await searchParams, mode: "signup" }} />;
}

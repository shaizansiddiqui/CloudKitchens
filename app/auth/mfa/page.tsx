import { redirect } from "next/navigation";
import { catalogueAccess, supabase } from "../../catalogue/data";
import { AuthenticatorForm } from "./authenticator-form";

type Factor = { id: string; friendly_name?: string; factor_type: string; status: string };

export default async function AuthenticatorPage() {
  const access = await catalogueAccess();
  if (!access) redirect("/sign-in?next=/profile");
  const user = await supabase<{ factors?: Factor[] }>("/auth/v1/user", access.token);
  const factors = (user.factors ?? []).filter(factor => factor.status === "verified" && factor.factor_type === "totp");

  return <main className="narrow-page">
    <header className="marketplace-heading"><h1>Authenticator verification</h1></header>
    <AuthenticatorForm factors={factors} />
  </main>;
}

"use server";

import { redirect } from "next/navigation";
import { catalogueAccess, supabase } from "../../catalogue/data";
import { authAttempt } from "../rate-limit";
import { saveSession, type Session } from "../session";

export type Enrollment = { id: string; secret: string; error: string };

export async function enrollAuthenticator(): Promise<Enrollment> {
  const access = await catalogueAccess();
  if (!access) redirect("/sign-in?next=/profile");
  try {
    await authAttempt("verify", access.id);
    const factor = await supabase<{ id: string; totp: { secret: string } }>("/auth/v1/factors", access.token, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ factor_type: "totp", issuer: "Homefin" }),
    });
    return { id: factor.id, secret: factor.totp.secret, error: "" };
  } catch {
    return { id: "", secret: "", error: "Authenticator setup is unavailable. Try again later." };
  }
}

export async function verifyAuthenticator(_: string, form: FormData) {
  const access = await catalogueAccess();
  if (!access) redirect("/sign-in?next=/profile");
  const factor = form.get("factor");
  const code = form.get("code");
  if (typeof factor !== "string" || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(factor)
    || typeof code !== "string" || !/^\d{6}$/.test(code.trim())) return "Choose an authenticator and enter its six-digit code.";

  const path = `/auth/v1/factors/${factor}`;
  const options = { method: "POST", headers: { "Content-Type": "application/json" } };
  try {
    await authAttempt("verify", access.id);
    const challenge = await supabase<{ id: string }>(path + "/challenge", access.token, { ...options, body: "{}" });
    const session = await supabase<Session>(path + "/verify", access.token, {
      ...options,
      body: JSON.stringify({ challenge_id: challenge.id, code: code.trim() }),
    });
    await saveSession(session);
  } catch {
    return "Verification failed. Wait for the next code and try again.";
  }
  redirect("/profile?success=Authenticator%20verified.");
}

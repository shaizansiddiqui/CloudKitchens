"use server";

import { createHash, randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import { authAttempt } from "./rate-limit";
import { oauthCookie, oauthProviders } from "./oauth";
import { redirect } from "next/navigation";
import { configured, SupabaseError, supabase } from "../catalogue/data";
import { accountUrl, authDestination } from "./destination";
import { saveSession, type Session } from "./session";

function authRequest<T>(path: string, body: object, method = "POST", token?: string) {
  return supabase<T>("/auth/v1/" + path, token, {
    method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
}

export async function manageAccount(data: FormData) {
  const mode = data.get("mode");
  if (typeof mode !== "string" || !["signup", "verify", "recover", "reset", "resend"].includes(mode)) redirect("/auth");
  const destination = authDestination(data.get("next"));
  const email = String(data.get("email") ?? "").trim();
  const password = String(data.get("password") ?? "");
  const code = String(data.get("code") ?? "").trim();
  const passwordRequired = mode === "signup" || mode === "reset";
  const codeRequired = mode === "verify" || mode === "reset";
  const failure = (error: string) => redirect(accountUrl(mode, destination) + "&error=" + encodeURIComponent(error));

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return failure("Enter a valid email address.");
  }
  if (passwordRequired && (password.length < 8 || password.length > 128)) {
    return failure("Use a password with 8 to 128 characters.");
  }
  if (codeRequired && !/^\d{6,10}$/.test(code)) return failure("Enter the code from your email.");

  const unavailable = process.env.NODE_ENV === "development"
    ? "The account service is unavailable. Check that your configured Supabase instance is running."
    : "The account service is temporarily unavailable. Try again shortly.";

  if (!configured()) return failure(unavailable);

  let session: Session | undefined;
  try {
    await authAttempt(codeRequired ? "verify" : "delivery", email.toLowerCase());
    if (mode === "signup") {
      const result = await authRequest<Partial<Session>>("signup", { email, password });
      if (result.access_token && result.expires_in) {
        session = { access_token: result.access_token, expires_in: result.expires_in };
      }
    } else if (mode === "resend") {
      await authRequest("resend", { email, type: "signup" });
    } else if (mode === "recover") {
      await authRequest("recover", { email });
    } else {
      session = await authRequest<Session>("verify", {
        email, token: code, type: mode === "reset" ? "recovery" : "email",
      });
      if (mode === "reset") await authRequest("user", { password }, "PUT", session.access_token);
    }
    if (session) await saveSession(session);
  } catch (error) {
    if (!(error instanceof SupabaseError)) {
      console.error("Account request failed", { mode, errorType: error instanceof Error ? error.name : "unknown" });
      return failure(unavailable);
    }
    if (error.status === 429) return failure("Too many attempts. Wait a few minutes and try again.");
    if (error.code === "email_address_not_authorized") {
      return failure("This environment cannot send email to that address.");
    }
    if (codeRequired && error.code === "otp_expired") {
      return failure("This email code is invalid or expired. Request a new code and enter the latest one.");
    }
    if (mode === "signup" && (error.code === "signup_disabled" || error.code === "email_provider_disabled")) {
      return failure("Email signup is currently unavailable.");
    }
    if (error.status >= 500) return failure(unavailable);
    return failure(codeRequired
      ? "The code or password could not be accepted. Check the code or request a new one."
      : "The request could not be completed. Check your details or try again shortly.");
  }

  if (session) redirect(destination);
  redirect(accountUrl(mode === "recover" ? "reset" : "verify", destination) + "&sent=1");
}

export async function startSocialSignIn(data: FormData) {
  const destination = authDestination(data.get("next"), "/explore");
  const provider = data.get("provider");
  const service = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const origin = process.env.AUTH_APP_URL || (await headers()).get("origin");
  const fail = (message: string) => redirect(accountUrl("signin", destination) + "&error=" + encodeURIComponent(message));

  if (typeof provider !== "string" || !Object.hasOwn(oauthProviders, provider) || !service || !origin) {
    return fail("Social sign-in is unavailable. Please try another method.");
  }
  const providerName = oauthProviders[provider as keyof typeof oauthProviders];
  const settings = await supabase<{ external?: Record<string, boolean> }>("/auth/v1/settings").catch(() => null);
  if (!settings?.external?.[provider]) return fail(providerName + " sign-in is currently unavailable.");

  const flow = randomBytes(16).toString("base64url");
  const verifier = randomBytes(32).toString("base64url");
  const callback = new URL("/auth/callback", origin);
  callback.searchParams.set("flow", flow);
  const authorize = new URL("/auth/v1/authorize", service);
  authorize.search = new URLSearchParams({
    provider,
    redirect_to: callback.toString(),
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "s256",
  }).toString();

  (await cookies()).set(oauthCookie, [flow, verifier, destination].join("|"), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  });
  redirect(authorize.toString());
}

type PhoneState = { phone: string; sent: boolean; error: string };

export async function phoneSignIn(destination: string, previous: PhoneState, data: FormData): Promise<PhoneState> {
  const intent = data.get("intent");
  if (intent === "change") return { phone: "", sent: false, error: "" };
  const entered = String(data.get("phone") ?? "").trim().replace(/[\s()-]/g, "");
  const phone = /^\d{10}$/.test(entered) ? "+91" + entered : entered;
  const failure = (error: string) => ({ ...previous, error });

  if (!/^\+[1-9]\d{7,14}$/.test(phone)) return failure("Enter a 10-digit Indian mobile number or include your country code.");
  if (intent !== "verify") {
    try {
      await authAttempt("delivery", phone);
      await authRequest("otp", { phone, channel: "sms", create_user: true });
      return { phone, sent: true, error: "" };
    } catch (error) {
      return failure(error instanceof SupabaseError && error.status === 429
        ? "Wait a minute before requesting another code."
        : "We could not send an SMS code. Check the number or try another sign-in method.");
    }
  }

  const code = String(data.get("code") ?? "").trim();
  if (!/^\d{6,10}$/.test(code)) return failure("Enter the code from your text message.");
  try {
    await authAttempt("verify", phone);
    const session = await authRequest<Session>("verify", { phone, token: code, type: "sms" });
    await saveSession(session);
  } catch (error) {
    return failure(error instanceof SupabaseError && error.status === 429
      ? "Too many attempts. Wait a few minutes and try again."
      : "This code could not be verified. Check it or request a new code.");
  }
  redirect(authDestination(destination, "/explore"));
}

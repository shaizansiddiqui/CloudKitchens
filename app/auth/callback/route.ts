import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { supabase } from "../../catalogue/data";
import { accountUrl, authDestination } from "../destination";
import { oauthCookie } from "../oauth";
import { saveSession, type Session } from "../session";

export async function GET(request: NextRequest) {
  const origin = process.env.AUTH_APP_URL || request.nextUrl.origin;
  const jar = await cookies();
  const [flow, verifier, next] = (jar.get(oauthCookie)?.value ?? "").split("|");
  const destination = authDestination(next, "/explore");
  const code = request.nextUrl.searchParams.get("code");
  const failure = () => NextResponse.redirect(new URL(
    accountUrl("signin", destination) + "&error=" + encodeURIComponent("Social sign-in could not be completed. Please try again."),
    origin,
  ));

  if (!flow || flow !== request.nextUrl.searchParams.get("flow") || !verifier) return failure();

  jar.delete(oauthCookie);
  if (!code) return failure();

  try {
    const session = await supabase<Session>("/auth/v1/token?grant_type=pkce", undefined, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ auth_code: code, code_verifier: verifier }),
    });
    if (!session.access_token || !session.expires_in) return failure();
    await saveSession(session);
  } catch {
    return failure();
  }
  return NextResponse.redirect(new URL(destination, origin));
}

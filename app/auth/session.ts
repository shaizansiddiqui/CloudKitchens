import { cookies } from "next/headers";
import { sessionCookie } from "../catalogue/data";

export type Session = { access_token: string; expires_in: number };

export async function saveSession(session: Session) {
  (await cookies()).set(sessionCookie, session.access_token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: session.expires_in,
  });
}

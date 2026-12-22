import type { NextRequest } from "next/server";
import { cookies } from "next/headers";
import { db } from "@/db";
import { members } from "@/db/schema";
import { hasEmail } from "@/lib/access";
import { LOGIN_NOTE_COOKIE, same } from "@/lib/auth";
import { OAUTH_COOKIE, googleReady, redirectUri, verifiedEmail } from "@/lib/google";
import { startSession } from "@/lib/session";

const go = (path: string) => new Response(null, { status: 303, headers: { Location: path, "Cache-Control": "no-store" } });

async function refuse(note: string) {
  (await cookies()).set(LOGIN_NOTE_COOKIE, note, { httpOnly: true, sameSite: "lax", maxAge: 60, path: "/login" });
  return go("/login");
}

/** Google sends people back here. Only an email that's on the team list (or a partner's) gets in. */
export async function GET(request: NextRequest) {
  const jar = await cookies();
  const [state, nonce, verifier] = (jar.get(OAUTH_COOKIE)?.value ?? "").split(".");
  jar.delete({ name: OAUTH_COOKIE, path: "/auth/google" });

  const q = request.nextUrl.searchParams;
  if (q.get("error") === "access_denied") return refuse("Sign-in was cancelled.");
  const code = q.get("code");
  if (!googleReady() || !code || !verifier || !same(state, q.get("state") ?? "")) return refuse("That sign-in expired. Try again.");

  const email = await verifiedEmail({ code, redirectUri: await redirectUri(), verifier, nonce });
  if (!email) return refuse("Google couldn't confirm who you are. Try again.");
  const [m] = await db.select().from(members).where(hasEmail(email));
  if (!m) return refuse(`${email} isn't on the list. Ask an admin to add it, or pick your other Google account.`);
  if (!m.active) return refuse(`${email} is switched off. Ask an admin.`);
  await startSession(m);
  return go(m.role === "reviewer" ? "/review" : "/");
}

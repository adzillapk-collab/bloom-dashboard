import type { NextRequest } from "next/server";
import { cookies } from "next/headers";
import { db } from "@/db";
import { members } from "@/db/schema";
import { hasEmail } from "@/lib/access";
import { HOME, LOGIN_NOTE_COOKIE, NEXT_COOKIE, isSharedPath, same, scopeOf } from "@/lib/auth";
import { OAUTH_COOKIE, googleReady, redirectUri, verifiedEmail } from "@/lib/google";
import { startSession } from "@/lib/session";

const go = (path: string) => new Response(null, { status: 303, headers: { Location: path, "Cache-Control": "no-store" } });

async function refuse(note: string) {
  (await cookies()).set(LOGIN_NOTE_COOKIE, note, { httpOnly: true, sameSite: "lax", maxAge: 60, path: "/login" });
  return go("/login");
}

/** Google sends people back here. Only an email an admin added (team, partner or client) gets in. */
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
  if (!m) return refuse(`${email} isn't on the list. Pick your other Google account, or ask us to add it.`);
  if (!m.active) return refuse(`${email} is switched off. Ask an admin.`);
  await startSession(m);
  // Someone who opened a shared link gets what the link was for. The proxy and the page still check it's theirs.
  const next = jar.get(NEXT_COOKIE)?.value ?? "";
  jar.delete(NEXT_COOKIE);
  return go(isSharedPath(next) ? next : HOME[scopeOf(m.role)]);
}

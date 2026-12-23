import { count, eq, isNull } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { cookies } from "next/headers";
import { db } from "@/db";
import { members, signupRequests } from "@/db/schema";
import { hasEmail } from "@/lib/access";
import { CALM, HOME, LOGIN_NOTE_COOKIE, NEXT_COOKIE, isSharedPath, same, scopeOf } from "@/lib/auth";
import { OAUTH_COOKIE, googleReady, redirectUri, verifiedPerson, type GooglePerson } from "@/lib/google";
import { startSession } from "@/lib/session";

const go = (path: string) => new Response(null, { status: 303, headers: { Location: path, "Cache-Control": "no-store" } });

const MAX_WAITING = 200;

/** Back to the sign-in page with a message. `calm` = nothing went wrong. */
async function refuse(note: string, calm = false) {
  (await cookies()).set(LOGIN_NOTE_COOKIE, (calm ? CALM : "") + note, { httpOnly: true, sameSite: "lax", maxAge: 60, path: "/login" });
  return go("/login");
}

/** Signs in nobody. Someone without a profile only leaves a request, which an admin sees behind the bell. */
async function notYet({ email, name }: GooglePerson, signup: boolean) {
  const [asked] = await db.select().from(signupRequests).where(eq(signupRequests.email, email));
  if (asked?.rejectedAt) return refuse(`${email} wasn't approved. Ask us if you think that's a mistake.`);
  if (asked) return refuse(`Your request is in. You can sign in with ${email} once we've approved it.`, true);
  if (!signup) return refuse(`${email} doesn't have an account yet. Create one below, or pick your other Google account.`);
  // Far more than we'd ever have waiting: somebody is making them on purpose.
  const [{ n }] = await db.select({ n: count() }).from(signupRequests).where(isNull(signupRequests.rejectedAt));
  if (n >= MAX_WAITING) return refuse("We can't take new accounts right now. Try again tomorrow.");
  await db.insert(signupRequests).values({ email, name }).onConflictDoNothing();
  return refuse(`Thanks, ${name}. Your request is in: you can sign in with ${email} once we've approved it.`, true);
}

/** Google sends people back here. Only an email an admin added or approved gets in. */
export async function GET(request: NextRequest) {
  const jar = await cookies();
  const [state, nonce, verifier, signup] = (jar.get(OAUTH_COOKIE)?.value ?? "").split(".");
  jar.delete({ name: OAUTH_COOKIE, path: "/auth/google" });

  const q = request.nextUrl.searchParams;
  if (q.get("error") === "access_denied") return refuse("Sign-in was cancelled.");
  const code = q.get("code");
  if (!googleReady() || !code || !verifier || !same(state, q.get("state") ?? "")) return refuse("That sign-in expired. Try again.");

  const person = await verifiedPerson({ code, redirectUri: await redirectUri(), verifier, nonce });
  if (!person) return refuse("Google couldn't confirm who you are. Try again.");
  const { email } = person;
  const [m] = await db.select().from(members).where(hasEmail(email));
  if (!m) return notYet(person, signup === "signup");
  if (!m.active) return refuse(`${email} is switched off. Ask an admin.`);
  await startSession(m);
  // Someone who opened a shared link gets what the link was for. The proxy and the page still check it's theirs.
  const next = jar.get(NEXT_COOKIE)?.value ?? "";
  jar.delete(NEXT_COOKIE);
  return go(isSharedPath(next) ? next : HOME[scopeOf(m.role)]);
}

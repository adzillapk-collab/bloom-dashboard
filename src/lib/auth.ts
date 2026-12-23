// Session tokens and the admin's emergency link. Web Crypto only, so it works in the proxy and in server code.
import type { Role } from "@/db/schema";

export const AUTH_COOKIE = "ch_auth";
export const SESSION_DAYS = 30;
/** What happened to the last sign-in, shown on the sign-in page. A cookie, so no email address ends up in a URL. */
export const LOGIN_NOTE_COOKIE = "ch_login_note";
/** In front of a note that isn't an error, such as "your request is in". */
export const CALM = "ok:";

/** SKIP_LOGIN=1 opens the tool as the admin without signing in. Only with `npm run dev`; a deployed build ignores it. */
export const skipLogin = () => process.env.NODE_ENV === "development" && process.env.SKIP_LOGIN === "1";

const enc = new TextEncoder();

function secret() {
  const s = process.env.AUTH_SECRET;
  if (!s) throw new Error("Set the AUTH_SECRET environment variable.");
  return s;
}

function toBase64Url(buf: ArrayBuffer) {
  let s = "";
  for (const b of new Uint8Array(buf)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export const randomToken = () => toBase64Url(crypto.getRandomValues(new Uint8Array(32)).buffer as ArrayBuffer);
export const sha256 = async (s: string) => toBase64Url(await crypto.subtle.digest("SHA-256", enc.encode(s)));

async function sign(data: string) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret()), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return toBase64Url(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
}

/** Compares without stopping at the first difference. */
export function same(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// ---------------------------------------------------------------- sessions

/** "account" is a partner: they only see their own clients. "client" only gets the pages under /client. */
export type Scope = "team" | "account" | "client";
export const scopeOf = (r: Role): Scope => (r === "reviewer" ? "account" : r === "client" ? "client" : "team");
/** Where each kind of person lands. */
export const HOME: Record<Scope, string> = { team: "/", account: "/review", client: "/client" };

/** The shared link someone opened before signing in, so they land on it afterwards. */
export const NEXT_COOKIE = "ch_next";
export const isSharedPath = (p: string) => /^\/(client|(client\/)?campaigns\/\d+|client\/ads\/\d+|creatives\/\d+)$/.test(p);

export type Session = { memberId: number; scope: Scope; version: number };

/** The person is part of the signed token, so nobody can switch to someone else's profile. */
export async function createSessionToken(s: Session) {
  const body = `${s.memberId}.${s.scope}.${s.version}.${Date.now() + SESSION_DAYS * 86_400_000}`;
  return `${body}.${await sign(`session:${body}`)}`;
}

/** Checks the signature and expiry only. The member row (active, version) is checked in session.ts. */
export async function readSession(token: string | undefined): Promise<Session | null> {
  const parts = token?.split(".") ?? [];
  if (parts.length !== 5) return null;
  const [id, scope, version, exp, sig] = parts;
  if (!same(sig, await sign(`session:${id}.${scope}.${version}.${exp}`))) return null;
  if (!(Number(exp) > Date.now()) || (scope !== "team" && scope !== "account" && scope !== "client")) return null;
  return { memberId: Number(id), scope, version: Number(version) };
}

// ---------------------------------------------------------------- emergency link

export const ADMIN_LINK_MINUTES = 10;

/** For `npm run admin:login`: signs the first admin in without Google. Only someone with AUTH_SECRET can make one. */
export async function createAdminLink() {
  const exp = Date.now() + ADMIN_LINK_MINUTES * 60_000;
  return `/auth/admin/${exp}.${await sign(`admin-link:${exp}`)}`;
}

export async function checkAdminLink(token: string) {
  const [exp, sig, extra] = token.split(".");
  return !!sig && extra === undefined && same(sig, await sign(`admin-link:${exp}`)) && Number(exp) > Date.now();
}

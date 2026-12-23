import "server-only";
import { headers } from "next/headers";

/** "Continue with Google", straight from Google (OpenID Connect). Only asks for a name and email, not for their files. */
export const OAUTH_COOKIE = "ch_oauth";

export const googleReady = () => !!process.env.GOOGLE_CLIENT_ID && !!process.env.GOOGLE_CLIENT_SECRET;

/** The address this person has Bloom open on. */
export async function appOrigin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const local = /^(localhost|127\.0\.0\.1)(:|$)/.test(host);
  const proto = h.get("x-forwarded-proto")?.split(",")[0] ?? (local ? "http" : "https");
  return `${proto}://${host}`;
}

/** The address Google sends people back to. It has to be listed on the client ID, so a faked Host gets refused there. */
export const redirectUri = async () => `${await appOrigin()}/auth/google/callback`;

export function signInUrl(p: { redirectUri: string; state: string; nonce: string; challenge: string }) {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: p.redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state: p.state,
    nonce: p.nonce,
    code_challenge: p.challenge,
    code_challenge_method: "S256",
    // Many people have a personal and a work account: let them pick.
    prompt: "select_account",
  }).toString();
  return url.toString();
}

type Claims = { iss?: string; aud?: string; exp?: number; nonce?: string; email?: string; email_verified?: boolean; name?: string };
export type GooglePerson = { email: string; name: string };

/** Swaps the code for the person's name and verified email address, or null if anything is off. */
export async function verifiedPerson(p: { code: string; redirectUri: string; verifier: string; nonce: string }): Promise<GooglePerson | null> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code: p.code,
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: p.redirectUri,
      code_verifier: p.verifier,
    }),
    cache: "no-store",
  });
  const body = (await res.json().catch(() => ({}))) as { id_token?: string; error?: string };
  if (!res.ok || !body.id_token) {
    console.error("Google sign-in failed:", res.status, body.error ?? "no id_token");
    return null;
  }
  return personFromClaims(readClaims(body.id_token), process.env.GOOGLE_CLIENT_ID!, p.nonce);
}

/** The token comes straight from Google over HTTPS, so (per the OpenID spec) its signature needn't be checked again. */
function readClaims(idToken: string): Claims {
  try {
    return JSON.parse(Buffer.from(idToken.split(".")[1] ?? "", "base64url").toString("utf8"));
  } catch {
    return {};
  }
}

export function personFromClaims(c: Claims, clientId: string, nonce: string): GooglePerson | null {
  const ok =
    (c.iss === "https://accounts.google.com" || c.iss === "accounts.google.com") &&
    c.aud === clientId &&
    c.nonce === nonce &&
    (c.exp ?? 0) * 1000 > Date.now() &&
    c.email_verified === true;
  // Emails are stored comma separated, so one with a comma or space in it can't be right.
  if (!ok || !c.email || /[\s,]/.test(c.email)) return null;
  const email = c.email.toLowerCase();
  return { email, name: (c.name ?? "").trim().slice(0, 80) || email.split("@")[0] };
}

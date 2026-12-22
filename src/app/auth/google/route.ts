import { cookies } from "next/headers";
import { randomToken, sha256 } from "@/lib/auth";
import { OAUTH_COOKIE, googleReady, redirectUri, signInUrl } from "@/lib/google";

/** Starts "Continue with Google". The cookie ties the answer to this browser. */
export async function GET() {
  if (!googleReady()) return new Response(null, { status: 303, headers: { Location: "/login" } });
  const [state, nonce, verifier] = [randomToken(), randomToken(), randomToken()];
  (await cookies()).set(OAUTH_COOKIE, `${state}.${nonce}.${verifier}`, {
    httpOnly: true,
    sameSite: "lax", // Google's redirect back has to carry it
    secure: process.env.NODE_ENV === "production",
    maxAge: 600,
    path: "/auth/google",
  });
  const url = signInUrl({ redirectUri: await redirectUri(), state, nonce, challenge: await sha256(verifier) });
  return new Response(null, { status: 303, headers: { Location: url, "Cache-Control": "no-store" } });
}

import { NextResponse, type NextRequest } from "next/server";
import { AUTH_COOKIE, HOME, NEXT_COOKIE, isSharedPath, readSession } from "@/lib/auth";

/** What a partner may open: their reviews, their clients' campaigns and ads. Everything else is the team's. */
const ACCOUNT_PATHS = [/^\/review$/, /^\/feedback$/, /^\/search$/, /^\/creatives\/\d+$/, /^\/campaigns\/\d+$/, /^\/clients\/\d+$/];
/** A direct client only gets their own area. */
const CLIENT_PATHS = [/^\/client$/, /^\/client\/videos$/, /^\/client\/(campaigns|ads)\/\d+$/];

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  // /logout clears a stale session; /auth/… is signing in.
  if (pathname === "/logout" || pathname.startsWith("/auth/")) return NextResponse.next();
  const session = await readSession(request.cookies.get(AUTH_COOKIE)?.value);

  if (pathname === "/login" || pathname === "/signup") {
    return session ? NextResponse.redirect(new URL(HOME[session.scope], request.url)) : NextResponse.next();
  }
  if (!session) {
    const res = NextResponse.redirect(new URL("/login", request.url));
    if (isSharedPath(pathname)) res.cookies.set(NEXT_COOKIE, pathname, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 1800, path: "/" });
    return res;
  }
  const allowed = { team: null, account: ACCOUNT_PATHS, client: CLIENT_PATHS }[session.scope];
  if (allowed && !allowed.some((p) => p.test(pathname))) return NextResponse.redirect(new URL(HOME[session.scope], request.url));
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg).*)"],
};

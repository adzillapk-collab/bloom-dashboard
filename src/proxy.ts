import { NextResponse, type NextRequest } from "next/server";
import { AUTH_COOKIE, readSession } from "@/lib/auth";

/** What a partner may open: their reviews, their clients' campaigns and ads. Everything else is the team's. */
const ACCOUNT_PATHS = [/^\/review$/, /^\/feedback$/, /^\/search$/, /^\/creatives\/\d+$/, /^\/campaigns\/\d+$/, /^\/clients\/\d+$/];

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  // /logout clears a stale session; /auth/… is signing in.
  if (pathname === "/logout" || pathname.startsWith("/auth/")) return NextResponse.next();
  const session = await readSession(request.cookies.get(AUTH_COOKIE)?.value);

  if (pathname === "/login") {
    return session ? NextResponse.redirect(new URL(session.scope === "account" ? "/review" : "/", request.url)) : NextResponse.next();
  }
  if (!session) return NextResponse.redirect(new URL("/login", request.url));
  if (session.scope === "account" && !ACCOUNT_PATHS.some((p) => p.test(pathname))) {
    return NextResponse.redirect(new URL("/review", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg).*)"],
};

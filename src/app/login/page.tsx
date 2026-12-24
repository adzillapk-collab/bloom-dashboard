import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CALM, LOGIN_NOTE_COOKIE, skipLogin } from "@/lib/auth";
import { googleReady } from "@/lib/google";
import { GoogleButton } from "@/components/google-button";
import { Logo } from "@/components/ui";

export const metadata: Metadata = { title: "Sign in" };
export const dynamic = "force-dynamic";

export default async function LoginPage() {
  if (skipLogin()) redirect("/auth/skip");
  const note = (await cookies()).get(LOGIN_NOTE_COOKIE)?.value;
  return (
    <main className="auth">
      <div className="auth-box">
        <div className="auth-brand">
          <Logo size={40} />
          <div>
            <div className="brand-name">Bloom</div>
            <div className="brand-sub">Creative management dashboard</div>
          </div>
        </div>
        <div className="panel">
          <div className="panel-body fields">
            {note && (
              <div className={note.startsWith(CALM) ? "box text-[13px] leading-relaxed" : "err"} role="status">
                {note.replace(CALM, "")}
              </div>
            )}
            {googleReady() ? (
              <GoogleButton href="/auth/google">Sign in with Google</GoogleButton>
            ) : (
              <div className="text-[13px] leading-relaxed">
                <b className="font-medium">Google login isn&apos;t set up yet.</b>
                <p className="dim mt-1">
                  Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET (the README has the steps). Until then an admin can get in with{" "}
                  <span className="mono text-text-2">npm run admin:login</span>.
                </p>
              </div>
            )}
          </div>
        </div>
        {googleReady() && (
          <p className="dim mt-4 text-center text-[13px]">
            New here?{" "}
            <Link href="/signup" className="link">
              Create an account
            </Link>
          </p>
        )}
      </div>
    </main>
  );
}


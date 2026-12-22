import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { LOGIN_NOTE_COOKIE, skipLogin } from "@/lib/auth";
import { googleReady } from "@/lib/google";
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
          <Logo size={34} />
          <div>
            <div className="brand-name text-[15px]">Creative Hub</div>
            <div className="brand-sub">Video ad production</div>
          </div>
        </div>
        <div className="panel">
          <div className="panel-body fields">
            {note && (
              <div className="err" role="alert">
                {note}
              </div>
            )}
            {googleReady() ? (
              // A plain link: this leaves the site, so it mustn't be prefetched or routed.
              // eslint-disable-next-line @next/next/no-html-link-for-pages
              <a href="/auth/google" className="btn block google">
                <GoogleMark /> Continue with Google
              </a>
            ) : (
              <div className="text-[12.5px] leading-relaxed">
                <b className="font-medium">Google login isn&apos;t set up yet.</b>
                <p className="dim mt-1">
                  Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET (the README has the steps). Until then an admin can get in with{" "}
                  <span className="mono text-text-2">npm run admin:login</span>.
                </p>
              </div>
            )}
          </div>
        </div>
        {googleReady() && <p className="dim mt-4 text-center text-[12px]">Only for people an admin has added.</p>}
      </div>
    </main>
  );
}

function GoogleMark() {
  return (
    <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden>
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.7 1.2 9.2 3.6l6.9-6.9C35.9 2.4 30.5 0 24 0 14.6 0 6.5 5.4 2.6 13.2l8 6.2C12.4 13.7 17.7 9.5 24 9.5z" />
      <path fill="#4285F4" d="M47 24.6c0-1.6-.2-3.1-.4-4.6H24v9h12.9c-.6 3-2.2 5.5-4.8 7.2l7.7 6C44.4 38 47 31.8 47 24.6z" />
      <path fill="#FBBC05" d="M10.5 28.6a14.5 14.5 0 0 1 0-9.2l-8-6.2a24 24 0 0 0 0 21.6l8-6.2z" />
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.2 1.5-4.9 2.3-8.2 2.3-6.3 0-11.6-4.2-13.5-9.9l-8 6.2C6.5 42.6 14.6 48 24 48z" />
    </svg>
  );
}

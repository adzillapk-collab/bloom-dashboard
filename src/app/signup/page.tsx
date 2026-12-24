import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { googleReady } from "@/lib/google";
import { GoogleButton } from "@/components/google-button";
import { Logo } from "@/components/ui";

export const metadata: Metadata = { title: "Create an account" };
export const dynamic = "force-dynamic";

/** Asks for access. Nobody gets in from here: an admin has to approve them first. */
export default function SignupPage() {
  if (!googleReady()) redirect("/login");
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
            <div className="text-[13px] leading-relaxed">
              <b className="font-medium">Create an account</b>
              <p className="dim mt-1">Use the Google account you work with. We&apos;ll check your request, and you can sign in once it&apos;s approved.</p>
            </div>
            <GoogleButton href="/auth/google?signup=1">Sign up with Google</GoogleButton>
          </div>
        </div>
        <p className="dim mt-4 text-center text-[13px]">
          Already have an account?{" "}
          <Link href="/login" className="link">
            Sign in
          </Link>
        </p>
      </div>
    </main>
  );
}

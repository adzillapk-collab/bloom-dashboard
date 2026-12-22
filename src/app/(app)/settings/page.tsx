import type { Metadata } from "next";
import { getNamingOptions, getTeam, getTeamPeople } from "@/lib/queries";
import { requireTeam } from "@/lib/access";
import Link from "next/link";
import { googleReady } from "@/lib/google";
import { ROLES, isTeamRole } from "@/lib/format";
import { TopBar } from "@/components/ui";
import { AddMemberForm, MemberRow, NamingGroup } from "./forms";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const me = await requireTeam();
  const [team, naming] = await Promise.all([me.role === "admin" ? getTeamPeople() : getTeam(true).then((t) => t.map((m) => ({ ...m, email: "" }))), getNamingOptions()]);

  return (
    <>
      <TopBar title="Settings" sub="Team and ad naming" />
      <div className="content">
        <div className="settings">
          <div className="s-sec">
            <div>
              <h3>Team</h3>
              <p>Everyone signs in with the Google account you add here (separate several with commas). The role decides which buttons they get:</p>
              <ul className="mt-2 space-y-1 text-[12px] text-text-3">
                {ROLES.filter((r) => isTeamRole(r.key)).map((r) => (
                  <li key={r.key}>
                    <span className="text-text-2">{r.label}:</span> {r.description.toLowerCase()}
                  </li>
                ))}
              </ul>
              <p className="mt-2">
                Partners sign in with Google too, and only see their own clients. Add them under{" "}
                <Link href="/clients" className="link">
                  Partners &amp; clients
                </Link>
                .
              </p>
            </div>
            <div>
              {!googleReady() && (
                <div className="box mb-3 text-[12.5px] text-amber">
                  Google login isn&apos;t set up yet, so nobody can sign in with it. You can already add everyone&apos;s email. The README has the setup steps.
                </div>
              )}
              {team.map((m) => (
                <MemberRow key={m.id} member={m} canManage={me.role === "admin"} isMe={m.id === me.id} />
              ))}
              {me.role === "admin" && (
                <div className="pt-3">
                  <AddMemberForm />
                </div>
              )}
            </div>
          </div>
          <div className="s-sec">
            <div>
              <h3>Ad naming</h3>
              <p>
                The dropdowns used to build every ad name: <span className="mono text-text-2">CREATIVEID_FORMAT_ANGLE_HOOK_VERSION</span>.
                Spaces and symbols are removed, so &ldquo;Before After&rdquo; becomes <span className="mono text-text-2">BeforeAfter</span>.
              </p>
            </div>
            <div className="fields !gap-5">
              <NamingGroup kind="format" title="Formats" rows={naming.rows.filter((r) => r.kind === "format")} />
              <NamingGroup kind="angle" title="Angles" rows={naming.rows.filter((r) => r.kind === "angle")} />
              <NamingGroup kind="hook" title="Hooks" rows={naming.rows.filter((r) => r.kind === "hook")} />
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

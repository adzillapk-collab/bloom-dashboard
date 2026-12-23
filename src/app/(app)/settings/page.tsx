import type { Metadata } from "next";
import { getNamingOptions, getTeam, getTeamPeople } from "@/lib/queries";
import { requireTeam } from "@/lib/access";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { googleReady } from "@/lib/google";
import { ACCESS, ROLES, can, isTeamRole } from "@/lib/format";
import { TopBar } from "@/components/ui";
import { AddMemberForm, MemberRow, NamingGroup } from "./forms";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const me = await requireTeam();
  const [team, naming] = await Promise.all([can.manage(me) ? getTeamPeople() : getTeam(true).then((t) => t.map((m) => ({ ...m, email: "" }))), getNamingOptions()]);

  return (
    <>
      <TopBar title="Settings" />
      <div className="content">
        <div className="settings">
          <div className="s-sec">
            <div>
              <h3>Team</h3>
              <p>People sign in with the Google email you add here. Several emails? Separate them with commas.</p>
              <details className="more mt-3">
                <summary>
                  <ChevronRight size={15} /> Roles and access
                </summary>
                <ul className="mt-2 space-y-1.5 text-[13px] text-text-3">
                  {ROLES.filter((r) => isTeamRole(r.key)).map((r) => (
                    <li key={r.key}>
                      <span className="text-text">{r.label}</span> {r.description.toLowerCase()}
                    </li>
                  ))}
                  {ACCESS.map((a) => (
                    <li key={a.key}>
                      <span className="text-text">{a.label} access:</span> {a.description.toLowerCase()}
                    </li>
                  ))}
                  <li>
                    <span className="text-text">Partners</span> only see their own clients. Add them under{" "}
                    <Link href="/clients" className="link">
                      Clients
                    </Link>
                    .
                  </li>
                </ul>
              </details>
            </div>
            <div>
              {!googleReady() && (
                <div className="box mb-3 text-[13px] text-amber">
                  Google login isn&apos;t set up yet, so nobody can sign in with it. You can already add everyone&apos;s email. The README has the setup steps.
                </div>
              )}
              {team.map((m) => (
                <MemberRow key={m.id} member={m} canManage={can.manage(me)} isMe={m.id === me.id} />
              ))}
              {can.manage(me) && (
                <div className="pt-3">
                  <AddMemberForm />
                </div>
              )}
            </div>
          </div>
          <div className="s-sec">
            <div>
              <h3>Ad naming</h3>
              <p>The choices used to build each ad&apos;s name for Ads Manager.</p>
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

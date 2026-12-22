import Link from "next/link";
import { Suspense } from "react";
import { SearchBox } from "@/components/search-box";
import { logout } from "@/app/actions";
import { requireMember } from "@/lib/session";
import { getClientTree, getClients, getMembers, getNamingOptions, getNavCounts, getProjects, getTeam, groupByPartner } from "@/lib/queries";
import { can, isTeamRole, roleLabel } from "@/lib/format";
import { visibleClientIds } from "@/lib/access";
import { Avatar, Logo } from "@/components/ui";
import { ClientTree, SideNav, type NavItem } from "@/components/sidebar";
import { ToastProvider } from "@/components/client";
import { NewCreativeProvider } from "@/components/new-creative";
import { CopyPromptButton, ImportDriveProvider } from "@/components/import-drive";
import { NewCampaignButton, NewCampaignProvider } from "@/components/new-campaign";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await requireMember();
  const isTeam = isTeamRole(me.role);
  // Partners only get their own clients: nothing else is loaded for them.
  const visible = await visibleClientIds(me);
  const [counts, allClients, people, team, naming, campaignList, fullTree] = await Promise.all([
    getNavCounts(me.id, visible),
    isTeam ? getClients() : Promise.resolve([]),
    getMembers(),
    isTeam ? getTeam() : Promise.resolve([]),
    getNamingOptions(),
    isTeam ? getProjects() : Promise.resolve([]),
    getClientTree(),
  ]);
  const clientList = allClients;
  const tree = visible ? fullTree.filter((c) => visible.includes(c.id)) : fullTree;
  // Plain campaign records for the drawers (the stats aren't needed there).
  const campaignsForForms = campaignList.map(({ client: _c, total: _t, counts: _n, lastActivity: _l, ...p }) => p);
  const { inReview, ready, myEdits } = counts;

  // Counts in blue are the ones waiting on you.
  const items: NavItem[] = isTeam
    ? [
        {
          href: "/",
          label: "Board",
          icon: "Columns3",
          count: can.edit(me.role) ? myEdits : undefined,
          mine: can.edit(me.role) && myEdits > 0,
          match: ["/"],
        },
        { href: "/review", label: "Review", icon: "Eye", count: inReview, mine: me.role === "admin" && inReview > 0 },
        { href: "/feedback", label: "Feedback", icon: "MessageSquare" },
        { href: "/search", label: "All ads", icon: "Search" },
        { href: "/launch", label: "Launch", icon: "Rocket", count: ready, mine: me.role === "media_buyer" && ready > 0 },
        { href: "/clients", label: "Partners & clients", icon: "Users", railOnly: true, match: ["/clients", "/campaigns", "/partners"] },
      ]
    : [
        { href: "/review", label: "To review", icon: "Eye", count: inReview, mine: inReview > 0 },
        { href: "/feedback", label: "Feedback", icon: "MessageSquare" },
        { href: "/search", label: "All ads", icon: "Search" },
      ];

  return (
    <ToastProvider>
      <NewCampaignProvider clients={clientList}>
        <ImportDriveProvider data={{ clients: clientList, team, projects: campaignsForForms, naming: { angle: naming.angle, hook: naming.hook } }}>
          <NewCreativeProvider
            data={{ clients: clientList, team, projects: campaignsForForms, naming: { format: naming.format, angle: naming.angle, hook: naming.hook } }}
          >
            <div className="app">
              <aside className="side">
                <Link href={isTeam ? "/" : "/review"} className="brand">
                  <Logo />
                  <div className="min-w-0">
                    <div className="brand-name">Creative Hub</div>
                    <div className="brand-sub">{isTeam ? "White-label ad production" : "Video ad review"}</div>
                  </div>
                </Link>
                {isTeam && (
                  <>
                    <div className="side-new">
                      <NewCampaignButton block variant="primary" />
                    </div>
                    <div className="side-new !-mt-1.5">
                      <CopyPromptButton naming={{ angle: naming.angle, hook: naming.hook }} />
                    </div>
                  </>
                )}
                <Suspense>
                  <SearchBox />
                </Suspense>
                <SideNav items={items} />
                <ClientTree
                  groups={groupByPartner(tree, people).map((g) => ({ partner: g.partner && { id: g.partner.id, name: g.partner.name }, clients: g.clients }))}
                  isTeam={isTeam}
                />
                <div className="side-foot">
                  {isTeam && <SideNav items={[{ href: "/settings", label: "Settings", icon: "Settings" }]} />}
                  <div className="me mt-3">
                    <Avatar member={me} size={28} />
                    <div className="min-w-0">
                      <b>{me.name}</b>
                      <span>{roleLabel(me.role)}</span>
                    </div>
                  </div>
                  <div className="me-links">
                    <form action={logout}>
                      <button type="submit">Sign out</button>
                    </form>
                  </div>
                </div>
              </aside>
              <div className="main">{children}</div>
            </div>
          </NewCreativeProvider>
        </ImportDriveProvider>
      </NewCampaignProvider>
    </ToastProvider>
  );
}

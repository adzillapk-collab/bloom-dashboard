import Link from "next/link";
import { Suspense } from "react";
import { SearchBox } from "@/components/search-box";
import { requireMember } from "@/lib/session";
import { getClientTree, getClients, getMembers, getNamingOptions, getNavCounts, getProjects, getTeam, groupByPartner } from "@/lib/queries";
import { can, isTeamRole } from "@/lib/format";
import { visibleClientIds } from "@/lib/access";
import { Logo } from "@/components/ui";
import { ClientTree, NewMenu, SideNav, UserMenu, type NavItem } from "@/components/sidebar";
import { ToastProvider } from "@/components/client";
import { NewCreativeProvider } from "@/components/new-creative";
import { ImportDriveProvider } from "@/components/import-drive";
import { NewCampaignProvider } from "@/components/new-campaign";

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
  const { inReview, ready } = counts;

  // Counts in blue are the ones waiting on you.
  const items: NavItem[] = isTeam
    ? [
        { href: "/", label: "Home", icon: "House", match: ["/"] },
        { href: "/review", label: "Review", icon: "Eye", count: inReview, mine: me.role === "admin" && inReview > 0, match: ["/review", "/feedback"] },
        { href: "/launch", label: "Launch", icon: "Rocket", count: ready, mine: can.launch(me.role) && ready > 0 },
        { href: "/search", label: "All ads", icon: "LayoutGrid", match: ["/search", "/board"] },
        { href: "/clients", label: "Clients", icon: "Users", railOnly: true, match: ["/clients", "/campaigns", "/partners"] },
      ]
    : [
        { href: "/review", label: "Review", icon: "Eye", count: inReview, mine: inReview > 0, match: ["/review", "/feedback"] },
        { href: "/search", label: "All ads", icon: "LayoutGrid" },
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
                  <Logo size={28} />
                  <span className="brand-name">Creative Hub</span>
                </Link>
                {isTeam && <NewMenu naming={{ angle: naming.angle, hook: naming.hook }} />}
                <Suspense>
                  <SearchBox />
                </Suspense>
                <SideNav items={items} />
                <ClientTree
                  groups={groupByPartner(tree, people).map((g) => ({ partner: g.partner && { id: g.partner.id, name: g.partner.name }, clients: g.clients }))}
                  isTeam={isTeam}
                />
                <UserMenu me={me} isTeam={isTeam} />
              </aside>
              <div className="main">{children}</div>
            </div>
          </NewCreativeProvider>
        </ImportDriveProvider>
      </NewCampaignProvider>
    </ToastProvider>
  );
}

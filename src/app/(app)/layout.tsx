import { cookies } from "next/headers";
import Link from "next/link";
import { Suspense } from "react";
import { SearchBox } from "@/components/search-box";
import { requireMember } from "@/lib/session";
import { countInStage, getClientTree, getClients, getMembers, getNamingOptions, getProjects, getSignups, getTeam, groupByPartner } from "@/lib/queries";
import { isTeamRole } from "@/lib/format";
import { visibleClientIds } from "@/lib/access";
import { Logo } from "@/components/ui";
import { ClientTree, NewMenu, SideNav, UserMenu, type NavItem } from "@/components/sidebar";
import { ToastProvider } from "@/components/client";
import { NewCreativeProvider } from "@/components/new-creative";
import { ImportDriveProvider, SidePrompt } from "@/components/import-drive";
import { SignupBell } from "@/components/signup-bell";
import { NewCampaignProvider } from "@/components/new-campaign";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await requireMember();
  const isTeam = isTeamRole(me.role);
  // Partners only get their own clients: nothing else is loaded for them.
  const visible = await visibleClientIds(me);
  const [inReview, allClients, people, team, naming, campaignList, fullTree, signups] = await Promise.all([
    countInStage("review", visible),
    isTeam ? getClients() : Promise.resolve([]),
    getMembers(),
    isTeam ? getTeam() : Promise.resolve([]),
    getNamingOptions(),
    isTeam ? getProjects() : Promise.resolve([]),
    getClientTree(),
    me.role === "admin" ? getSignups() : null,
  ]);
  const pins = ((await cookies()).get("pins")?.value ?? "").split(".").map(Number).filter(Boolean);
  const tree = visible ? fullTree.filter((c) => visible.includes(c.id)) : fullTree;
  // Only what the drawers show: all of this goes to the browser with every page.
  const clientList = allClients.map((c) => ({
    id: c.id,
    name: c.name,
    businessName: c.businessName,
    code: c.code,
    nextNumber: c.nextNumber,
    services: c.services,
    defaultBrief: c.defaultBrief,
    assetsFolderUrl: c.assetsFolderUrl,
  }));
  const campaignsForForms = campaignList.map((p) => ({ id: p.id, name: p.name, clientId: p.clientId }));

  // Counts in blue are the ones waiting on you.
  const items: NavItem[] = isTeam
    ? [
        { href: "/", label: "Home", icon: "House", match: ["/"] },
        { href: "/review", label: "Review", icon: "Eye", count: inReview, mine: me.role === "admin" && inReview > 0, match: ["/review", "/feedback"] },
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
                  <Logo size={34} />
                  <span className="brand-name">Bloom</span>
                </Link>
                {signups && <SignupBell requests={signups} clients={allClients.filter((c) => !c.partnerId).map((c) => ({ id: c.id, name: c.name }))} />}
                {isTeam && <NewMenu naming={{ angle: naming.angle, hook: naming.hook }} />}
                {isTeam && <SidePrompt />}
                <Suspense>
                  <SearchBox />
                </Suspense>
                <SideNav items={items} />
                <ClientTree
                  groups={groupByPartner(tree, people).map((g) => ({ partner: g.partner && { id: g.partner.id, name: g.partner.name }, 
                    // Our Drive folders stay with the team.
                    clients: isTeam ? g.clients : g.clients.map((c) => ({ ...c, assetsFolderUrl: "", deliveryFolderUrl: "" })),
                  }))}
                  isTeam={isTeam}
                  pins={pins}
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

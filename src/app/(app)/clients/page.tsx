import type { Metadata } from "next";
import Link from "next/link";
import { getClientCovers, getClients, getPartners, getProjects, getStageCounts } from "@/lib/queries";
import { requireTeam } from "@/lib/access";
import { summarizeClients } from "@/lib/client-summary";
import { ClientDirectory, type DirectoryGroup } from "@/components/client-directory";
import { ButtonLink, EmptyState, TopBar } from "@/components/ui";

export const metadata: Metadata = { title: "Clients" };

export default async function ClientsPage({ searchParams }: { searchParams: Promise<{ deleted?: string; ads?: string }> }) {
  await requireTeam();
  const sp = await searchParams;
  const [all, campaigns, stages, partners] = await Promise.all([getClients(true), getProjects(), getStageCounts(), getPartners(true)]);
  const active = summarizeClients(all.filter((c) => !c.archived), stages, campaigns);
  const covers = await getClientCovers(active.map((c) => c.id));
  const archived = all.filter((c) => c.archived);
  // Every partner gets a section (even before their first client), then our direct clients.
  const groups: DirectoryGroup[] = [
    ...partners.map((p) => ({ partner: { id: p.id, name: p.name, active: p.active }, clients: active.filter((c) => c.partnerId === p.id) })),
    { partner: null, clients: active.filter((c) => !c.partnerId || !partners.some((p) => p.id === c.partnerId)) },
  ].filter((g) => g.partner || g.clients.length);

  return (
    <>
      <TopBar title="Clients" sub={active.length > 0 && `${active.length} active, A to Z`}>
        <ButtonLink href="/partners/new">Add partner</ButtonLink>
        <ButtonLink href="/clients/new" variant="primary">
          Add client
        </ButtonLink>
      </TopBar>
      <div className="content wide">
        {sp.deleted && (
          <div className="flash">
            Deleted {sp.deleted}
            {Number(sp.ads) > 0 ? ` and its ${sp.ads} ad${sp.ads === "1" ? "" : "s"}` : ""}.
          </div>
        )}
        {active.length === 0 && partners.length === 0 ? (
          <EmptyState title="No clients yet">Add the businesses you make ads for.</EmptyState>
        ) : (
          <ClientDirectory groups={groups} covers={covers} />
        )}
        {archived.length > 0 && (
          <>
            <div className="section-title">
              <h2>Archived</h2>
            </div>
            <div className="chips">
              {archived.map((c) => (
                <Link key={c.id} href={`/clients/${c.id}?tab=settings`} className="chip !pr-2.5">
                  {c.name}
                </Link>
              ))}
            </div>
          </>
        )}
      </div>
    </>
  );
}

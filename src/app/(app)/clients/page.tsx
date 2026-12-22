import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { getClients, getPartners, getProjects, getWeeklyStats } from "@/lib/queries";
import { requireTeam } from "@/lib/access";
import type { Member } from "@/db/schema";
import { ButtonLink, ClientMark, EmptyState, TopBar } from "@/components/ui";

export const metadata: Metadata = { title: "Clients" };

export default async function ClientsPage({ searchParams }: { searchParams: Promise<{ deleted?: string; ads?: string }> }) {
  await requireTeam();
  const sp = await searchParams;
  const [all, campaigns, stats, partners] = await Promise.all([getClients(true), getProjects(), getWeeklyStats(), getPartners(true)]);
  const active = all.filter((c) => !c.archived);
  const archived = all.filter((c) => c.archived);
  // Every partner gets a section (even before their first client), then our direct clients.
  const groups: { partner: Member | null; clients: typeof active }[] = [
    ...partners.map((p) => ({ partner: p, clients: active.filter((c) => c.partnerId === p.id) })),
    { partner: null, clients: active.filter((c) => !c.partnerId || !partners.some((p) => p.id === c.partnerId)) },
  ].filter((g) => g.partner || g.clients.length);
  const headed = partners.length > 0;

  return (
    <>
      <TopBar title="Clients">
        <ButtonLink href="/partners/new">Add partner</ButtonLink>
        <ButtonLink href="/clients/new" variant="primary">
          Add client
        </ButtonLink>
      </TopBar>
      <div className="content">
        {sp.deleted && (
          <div className="flash">
            Deleted {sp.deleted}
            {Number(sp.ads) > 0 ? ` and its ${sp.ads} ad${sp.ads === "1" ? "" : "s"}` : ""}.
          </div>
        )}
        {active.length === 0 && partners.length === 0 ? (
          <EmptyState title="No clients yet">Add the businesses you make ads for.</EmptyState>
        ) : (
          groups.map((g) => (
            <section key={g.partner?.id ?? "direct"} className="mb-9">
              {headed && (
                <div className="section-title !mt-0">
                  <h2>{g.partner ? `${g.partner.name}'s clients` : "Direct clients"}</h2>
                  {g.partner && !g.partner.active && <span>switched off</span>}
                  <div className="spacer" />
                  {g.partner && (
                    <ButtonLink href={`/partners/${g.partner.id}`} sm variant="ghost">
                      Manage {g.partner.name}
                    </ButtonLink>
                  )}
                </div>
              )}
              <div className="list">
                {g.clients.length === 0 && (
                  <div className="li dim">
                    <span className="li-main">No clients yet.</span>
                    <ButtonLink href={`/clients/new?partner=${g.partner?.id}`} sm>
                      Add one
                    </ButtonLink>
                  </div>
                )}
                {g.clients.map((c) => {
                  const mine = campaigns.filter((p) => p.clientId === c.id);
                  const week = stats.clients.find((s) => s.client.id === c.id);
                  return (
                    <Link key={c.id} href={`/clients/${c.id}`} className="li">
                      <ClientMark client={c} size={40} />
                      <span className="li-main">
                        <span className="li-title">{c.name}</span>
                        <span className="li-sub">
                          {mine.length} campaign{mine.length === 1 ? "" : "s"}
                          {c.weeklyQuota > 0 && ` · ${week?.delivered ?? 0} of ${c.weeklyQuota} approved this week`}
                        </span>
                      </span>
                      <span className="li-acts">
                        {!!week?.inReview && <span className="badge t-amber">{week.inReview} to review</span>}
                        <ChevronRight size={18} className="text-text-4" />
                      </span>
                    </Link>
                  );
                })}
              </div>
            </section>
          ))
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

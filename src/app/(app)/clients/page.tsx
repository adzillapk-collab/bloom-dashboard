import type { Metadata } from "next";
import Link from "next/link";
import { getClients, getPartners, getProjects, getWeeklyStats } from "@/lib/queries";
import { requireTeam } from "@/lib/access";
import type { Member } from "@/db/schema";
import { ButtonLink, EmptyState, Tag, TopBar, cx } from "@/components/ui";

export const metadata: Metadata = { title: "Partners & clients" };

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
      <TopBar title="Partners & clients" sub="White-label partners with their clients, and the clients we work with directly">
        <ButtonLink href="/partners/new">Add partner</ButtonLink>
        <ButtonLink href="/clients/new" variant="primary">
          Add client
        </ButtonLink>
      </TopBar>
      <div className="content">
        {sp.deleted && (
          <div className="box mb-4 text-[12.5px]">
            Deleted <b className="font-medium">{sp.deleted}</b>
            {Number(sp.ads) > 0 ? ` and its ${sp.ads} ad${sp.ads === "1" ? "" : "s"}` : ""}.
          </div>
        )}
        {active.length === 0 && partners.length === 0 ? (
          <EmptyState title="No clients yet.">Add the businesses we make ads for, white label or direct.</EmptyState>
        ) : (
          groups.map((g) => (
          <section key={g.partner?.id ?? "direct"} className="mb-8">
            {headed && (
              <div className="section-title !mt-0">
                <h2>
                  {g.partner ? (
                    <Link href={`/partners/${g.partner.id}`} className="hover:text-blue-text">
                      {g.partner.name}
                    </Link>
                  ) : (
                    "Direct"
                  )}
                  <span className="dim ml-2 text-[12px] font-normal">
                    {g.partner ? "Partner · white label" : "Our own clients"} · {g.clients.length} client{g.clients.length === 1 ? "" : "s"}
                    {g.partner && !g.partner.active && " · paused"}
                  </span>
                </h2>
                {g.partner && (
                  <span className="flex gap-3 text-[12px]">
                    <Link href={`/clients/new?partner=${g.partner.id}`} className="link">
                      Add client
                    </Link>
                    <Link href={`/partners/${g.partner.id}`} className="link">
                      Google email & details
                    </Link>
                  </span>
                )}
              </div>
            )}
            {g.clients.length === 0 && <div className="dim mb-2 text-[12.5px]">No clients for {g.partner?.name} yet.</div>}
          <div className="campaigns">
            {g.clients.map((c) => {
              const mine = campaigns.filter((p) => p.clientId === c.id);
              const week = stats.clients.find((s) => s.client.id === c.id);
              const done = week?.delivered ?? 0;
              const pct = c.weeklyQuota ? Math.min(100, (done / c.weeklyQuota) * 100) : 0;
              const toReview = mine.reduce((a, p) => a + p.counts.review, 0);
              return (
                <Link key={c.id} href={`/clients/${c.id}`} className="ccard">
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="ccard-title">{c.name}</div>
                      <div className="ccard-meta">{[c.businessName !== c.name && c.businessName, c.location].filter(Boolean).join(" · ") || "–"}</div>
                    </div>
                    <Tag>{c.code}</Tag>
                  </div>
                  <div className="ccard-meta mt-3">
                    {mine.length} campaign{mine.length === 1 ? "" : "s"}
                    {toReview > 0 && <span className="text-amber"> · {toReview} to review</span>}
                  </div>
                  <div className="mt-auto pt-3">
                    <div className="flex items-center gap-3 text-[12px]">
                      <div className={cx("quota flex-1", c.weeklyQuota > 0 && done >= c.weeklyQuota && "full")}>
                        <i style={{ width: `${pct}%` }} />
                      </div>
                      <span className="num text-text">
                        {done}/{c.weeklyQuota}
                      </span>
                      <span className="dim">this week</span>
                    </div>
                  </div>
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

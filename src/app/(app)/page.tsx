import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronRight, CheckCircle2 } from "lucide-react";
import { requireTeam } from "@/lib/access";
import { getClients, getMembers, getProjects, getWeeklyStats, listCreatives, type CreativeRow } from "@/lib/queries";
import { can, timeAgo } from "@/lib/format";
import { EmptyState, Thumb, TopBar } from "@/components/ui";
import { CampaignCard, coversOf } from "@/components/campaign-card";
import { ImportDriveButton } from "@/components/import-drive";
import { NewCampaignButton } from "@/components/new-campaign";

/** Two questions: what needs me now, and where is everything? */
export default async function HomePage() {
  const me = await requireTeam();
  const [rows, campaigns, stats, team, clients] = await Promise.all([listCreatives(), getProjects(), getWeeklyStats(), getMembers(), getClients()]);
  const withStatus = (...s: CreativeRow["status"][]) => rows.filter((r) => s.includes(r.status));
  const nameOf = (role: string) => team.find((m) => m.role === role)?.name ?? "someone";

  // The admin approves direct clients' ads; a partner approves their own.
  const partnerIds = new Set(team.filter((m) => m.role === "reviewer").map((m) => m.id));
  const forPartner = (c: CreativeRow) => !!c.client.partnerId && partnerIds.has(c.client.partnerId);
  const review = withStatus("review").sort((a, b) => +(a.submittedAt ?? a.updatedAt) - +(b.submittedAt ?? b.updatedAt));
  const myReview = me.role === "admin" ? review.filter((c) => !forPartner(c)) : [];
  const waiting = review.filter((c) => !myReview.includes(c));
  const changes = withStatus("revisions").filter((c) => me.role === "admin" || c.assigneeId === me.id);
  const toMake = withStatus("brief", "editing").filter((c) => c.assigneeId === me.id);
  const ready = withStatus("approved");
  const s = (n: number) => (n === 1 ? "" : "s");

  type Todo = { key: string; items: CreativeRow[]; title: string; sub: string; href: string };
  const todos: Todo[] = [
    {
      key: "review",
      items: myReview,
      title: `${myReview.length} ad${s(myReview.length)} to review`,
      sub: myReview[0] ? `Watch and approve · oldest sent ${timeAgo(myReview[0].submittedAt ?? myReview[0].updatedAt)}` : "",
      href: "/review",
    },
    {
      key: "changes",
      items: changes,
      title: `${changes.length} ad${s(changes.length)} need${changes.length === 1 ? "s" : ""} changes`,
      sub: "Read the notes, then add the new version",
      href: changes.length === 1 ? `/creatives/${changes[0].id}` : "/review?tab=changes",
    },
    {
      key: "make",
      items: toMake,
      title: `${toMake.length} ad${s(toMake.length)} to make`,
      sub: "Briefed and assigned to you",
      href: toMake.length === 1 ? `/creatives/${toMake[0].id}` : "/board?mine=1",
    },
    {
      key: "launch",
      items: can.launch(me.role) ? ready : [],
      title: `${ready.length} ad${s(ready.length)} ready to launch`,
      sub: "Copy the name into Ads Manager, then mark it live",
      href: "/launch",
    },
  ].filter((t) => t.items.length > 0);

  const delivered = stats.clients.reduce((a, c) => a + c.delivered, 0);
  const quota = stats.clients.reduce((a, c) => a + c.quota, 0);
  const cover = coversOf(rows);
  const quiet: ReactNode[] = [
    waiting.length > 0 && `${waiting.length} waiting for ${[...new Set(waiting.map((c) => (forPartner(c) ? team.find((m) => m.id === c.client.partnerId)!.name : nameOf("admin"))))].join(" and ")}`,
    !can.launch(me.role) && ready.length > 0 && `${ready.length} with ${nameOf("media_buyer")} to launch`,
  ].filter(Boolean);

  return (
    <>
      <TopBar title={`Hi ${me.name.split(" ")[0]}`} sub={quota ? `${delivered} of ${quota} ads approved this week` : `${delivered} approved this week`} />
      <div className="content">
        <section>
          <div className="section-title !mt-0">
            <h2>Needs you</h2>
          </div>
          <div className="list">
            {todos.map((t) => (
              <Link key={t.key} href={t.href} className="li">
                <span className="stack">
                  {t.items.slice(0, 3).map((c) => (
                    <Thumb key={c.id} fileId={c.latestFileId} />
                  ))}
                </span>
                <span className="li-main">
                  <span className="li-title">{t.title}</span>
                  <span className="li-sub">{t.sub}</span>
                </span>
                <ChevronRight size={18} className="shrink-0 text-text-4" />
              </Link>
            ))}
            {todos.length === 0 && (
              <div className="li">
                <span className="li-ic t-green">
                  <CheckCircle2 size={24} />
                </span>
                <span className="li-main">
                  <span className="li-title">You&apos;re all caught up</span>
                  <span className="li-sub">New work shows up here.</span>
                </span>
              </div>
            )}
          </div>
          {quiet.length > 0 && <p className="dim mt-3 px-1 text-[13px]">{quiet.join(" · ")}</p>}
        </section>

        <section>
          <div className="section-title">
            <h2>Campaigns</h2>
            <div className="spacer" />
            {campaigns.length > 0 && <NewCampaignButton sm />}
          </div>
          {campaigns.length === 0 ? (
            <EmptyState
              title={clients.length ? "Start with your first campaign" : "Add your first client"}
              actions={
                clients.length ? (
                  <>
                    <ImportDriveButton primary label="Add videos from Drive" />
                    <NewCampaignButton />
                  </>
                ) : (
                  <Link href="/clients/new" className="btn primary">
                    Add client
                  </Link>
                )
              }
            >
              {clients.length ? "Paste a Google Drive folder and its videos become ads to review." : "Then paste a Drive folder and its videos become ads to review."}
            </EmptyState>
          ) : (
            <div className="campaigns">
              {campaigns.map((p) => (
                <CampaignCard key={p.id} p={p} covers={cover(p.id)} />
              ))}
            </div>
          )}
        </section>
      </div>
    </>
  );
}

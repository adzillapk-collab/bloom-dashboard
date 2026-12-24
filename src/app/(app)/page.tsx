import { Fragment, type ReactNode } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { requireTeam } from "@/lib/access";
import type { Status } from "@/db/schema";
import { getCampaignCovers, getClientCovers, getClients, getDeliveredThisWeek, getMembers, getProjects, getStageCounts, onlyAdIn, reviewsWaitingSince, workOf } from "@/lib/queries";
import { needingAttention, summarizeClients } from "@/lib/client-summary";
import { ClientCard } from "@/components/client-card";
import { EmptyState } from "@/components/ui";
import { CampaignCard } from "@/components/campaign-card";
import { ImportDriveButton } from "@/components/import-drive";
import { NewCampaignButton } from "@/components/new-campaign";
import { can } from "@/lib/format";

const RECENT = 6;

/** One sentence on where things stand, the clients that need something, then what was worked on last. */
export default async function HomePage() {
  const me = await requireTeam();
  // Approves direct clients' ads, so sees everything there is to review and edit.
  const lead = can.review(me);
  // Only makes the videos: their sentence is about their own ads, not everyone's.
  const editor = !lead && can.produce(me);
  // Counts, not the ads themselves: this page opens the most, and has to stay quick however many ads there are.
  const [counts, campaigns, approved, team, clients, mine] = await Promise.all([
    getStageCounts(),
    getProjects(),
    getDeliveredThisWeek(),
    getMembers(),
    getClients(),
    // Whoever leads sees all the editing going on; everyone else sees their own share of it.
    lead ? null : workOf(me.id),
  ]);
  const clientOf = new Map(clients.map((c) => [c.id, c]));
  const director = (team.find((m) => m.role === "creative_director") ?? team.find(can.manage))?.name ?? "someone";
  const inStages = (...s: Status[]) => counts.filter((r) => s.includes(r.status));
  const sum = (list: { n: number }[]) => list.reduce((a, r) => a + r.n, 0);

  // The creative director (or an admin) approves direct clients' ads; a partner approves their own.
  const partnerOf = (clientId: number) => team.find((m) => m.role === "reviewer" && m.id === clientOf.get(clientId)?.partnerId);
  const review = inStages("review");
  const waiting = lead ? review.filter((r) => partnerOf(r.clientId)) : review;
  const reviews = lead ? review.filter((r) => !partnerOf(r.clientId)) : review;
  const ready = inStages("approved");
  const withClients = inStages("client_review");
  const myOwn = (...s: Status[]) => (mine ?? []).filter((r) => s.includes(r.status));
  const editing = mine ? myOwn("brief", "editing", "revisions") : inStages("brief", "editing", "revisions");

  // The page's opening sentence, one part per stage. A count of one opens that ad.
  const only = async (n: number, statuses: Status[], href: string, scope?: Parameters<typeof onlyAdIn>[1]) => {
    const id = n === 1 ? await onlyAdIn(statuses, scope) : null;
    return id ? `/creatives/${id}` : href;
  };
  const editingHref = editing.length > 0 && editing.every((r) => r.status === "revisions") ? "/review?tab=changes" : lead ? "/board" : "/board?mine=1";
  const own = async (emoji: string, rest: string, ...s: Status[]) => {
    const n = sum(myOwn(...s));
    return { emoji, n, rest, href: await only(n, s, "/board?mine=1", { assigneeId: me.id }) };
  };
  const forEditor = editor && (await Promise.all([own("💬", "to change", "revisions"), own("✂️", "to edit", "brief", "editing"), own("👀", "in review", "review", "client_review")]));
  const [reviewsHref, readyHref, editHref, since] = await Promise.all([
    only(sum(reviews), ["review"], "/review", { clientIds: reviews.map((r) => r.clientId) }),
    only(sum(ready), ["approved"], "/board"),
    only(sum(editing), ["brief", "editing", "revisions"], editingHref, lead ? {} : { assigneeId: me.id }),
    lead && waiting.length > 0 ? reviewsWaitingSince() : [],
  ]);
  const glance = forEditor || [
    { emoji: "🎬", n: sum(reviews), rest: lead ? "to review" : "in review", href: reviewsHref },
    { emoji: "🚀", n: sum(ready), rest: "ready to launch", href: readyHref },
    { emoji: "✂️", n: sum(editing), rest: lead ? "being edited" : "to edit", href: editHref },
  ];
  // Word by word, since each one comes into focus on its own. A count and its emoji stay together.
  const sentence: ReactNode[] = [
    ...`Hi ${me.name.split(" ")[0]}, right now you have`.split(" "),
    ...glance.flatMap((g, i) => {
      const last = i === glance.length - 1;
      const end = last ? "." : i === glance.length - 2 ? "" : ",";
      return [
        ...(last ? ["and"] : []),
        <Link key={g.rest} href={g.href}>
          <span className="emoji" aria-hidden>
            {g.emoji}
          </span>
          <b>
            {g.n || "no"} ad{g.n === 1 ? "" : "s"}
          </b>
        </Link>,
        ...`${g.rest}${end}`.split(" "),
      ];
    }),
  ];

  const delivered = clients.reduce((a, c) => a + (approved.get(c.id) ?? 0), 0);
  const quota = clients.reduce((a, c) => a + c.weeklyQuota, 0);
  const waitingClients = needingAttention(summarizeClients(clients, counts, campaigns));
  const shown = waitingClients.slice(0, 8);
  const touched = (p: (typeof campaigns)[number]) => +(p.lastActivity ?? p.createdAt);
  const latest = [...campaigns].sort((a, b) => touched(b) - touched(a)).slice(0, RECENT);
  const [clientCovers, campaignCovers] = await Promise.all([getClientCovers(shown.map((c) => c.id)), getCampaignCovers(latest.map((p) => p.id))]);
  // Whose review they're waiting for, the longest-waiting ad's first.
  const sinceOf = new Map(since.map((r) => [r.clientId, +new Date(r.since)]));
  const reviewers = [
    ...new Set([...waiting].sort((a, b) => (sinceOf.get(a.clientId) ?? 0) - (sinceOf.get(b.clientId) ?? 0)).map((r) => partnerOf(r.clientId)?.name ?? director)),
  ].join(" and ");
  const quiet = [
    quota ? `${delivered} of ${quota} ads approved this week` : `${delivered} approved this week`,
    lead && waiting.length > 0 && `${sum(waiting)} waiting for ${reviewers}`,
    withClients.length > 0 && `${sum(withClients)} waiting for ${withClients.length === 1 ? clientOf.get(withClients[0].clientId)!.name : "clients"}`,
  ].filter(Boolean);

  return (
    <>
      <div className="content !pt-6">
        <section className="glance">
          <h1>
            {sentence.map((word, i) => (
              <Fragment key={i}>
                <span className="w" style={{ ["--i" as string]: i }}>
                  {word}
                </span>{" "}
              </Fragment>
            ))}
          </h1>
          <p style={{ ["--i" as string]: sentence.length }}>{quiet.join(" · ")}</p>
        </section>

        {waitingClients.length > 0 && clients.length > 1 && (
          <section>
            <div className="section-title">
              <h2>Clients waiting on something</h2>
              <div className="spacer" />
              <Link href="/clients" className="btn sm">
                All {clients.length} clients <ChevronRight size={14} />
              </Link>
            </div>
            <div className="clients">
              {shown.map((c) => (
                <ClientCard key={c.id} c={c} covers={clientCovers.get(c.id)} />
              ))}
            </div>
            {waitingClients.length > 8 && <p className="dim mt-3 text-[13px]">And {waitingClients.length - 8} more under All clients.</p>}
          </section>
        )}

        <section>
          <div className="section-title">
            <h2>{campaigns.length > RECENT ? "Latest campaigns" : "Campaigns"}</h2>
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
              {latest.map((p) => (
                <CampaignCard key={p.id} p={p} covers={campaignCovers.get(p.id) ?? []} />
              ))}
            </div>
          )}
        </section>
      </div>
    </>
  );
}

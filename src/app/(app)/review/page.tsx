import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, MessageSquare, Play } from "lucide-react";
import { countInStage, listCreatives } from "@/lib/queries";
import { requireMember } from "@/lib/session";
import { visibleClientIds } from "@/lib/access";
import { driveThumbnailUrl } from "@/lib/drive";
import { Ago, ButtonLink, ClientMark, EmptyState, Thumb, TopBar } from "@/components/ui";
import { ReviewTabs } from "@/components/review-tabs";
import { HoverLink } from "@/components/hover-link";
import { Pick, SelectAds, SelectButton } from "@/components/select-ads";
import { selectRules } from "@/lib/format";

export const metadata: Metadata = { title: "Review" };

export default async function ReviewPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const me = await requireMember();
  const asked = (await searchParams).tab;
  const tab = asked === "changes" || asked === "client" ? asked : "waiting";
  const clientIds = await visibleClientIds(me);
  // Only the open tab's ads are loaded; the others just show how many.
  const [ads, waiting, changing, withClients] = await Promise.all([
    listCreatives({ statuses: [tab === "waiting" ? "review" : tab === "client" ? "client_review" : "revisions"], clientIds }),
    countInStage("review", clientIds),
    countInStage("revisions", clientIds),
    countInStage("client_review", clientIds),
  ]);
  const inReview = tab === "waiting" ? ads : [];
  const rows = tab === "waiting" ? [] : ads;
  const since = (c: (typeof inReview)[number]) => c.submittedAt ?? c.updatedAt;
  inReview.sort((a, b) => +since(a) - +since(b));
  if (tab === "client") rows.sort((a, b) => +a.updatedAt - +b.updatedAt);
  // One group per campaign, oldest waiting first.
  const groups: { key: string; items: typeof inReview }[] = [];
  for (const c of inReview) {
    const key = `${c.clientId}:${c.projectId ?? 0}`;
    const g = groups.find((x) => x.key === key);
    if (g) g.items.push(c);
    else groups.push({ key, items: [c] });
  }

  return (
    <>
      <TopBar title="Review">
        {tab === "waiting" && inReview.length > 1 && (
          <ButtonLink href={`/creatives/${groups[0].items[0].id}`} variant="primary">
            <Play size={13} fill="currentColor" /> Start reviewing
          </ButtonLink>
        )}
      </TopBar>
      <div className="content">
        <SelectAds key={tab} rules={selectRules(me)}>
        <div className="toolbar">
          <ReviewTabs on={tab} waiting={waiting} changes={changing} client={withClients} />
          {inReview.length > 0 && <SelectButton className="ml-auto" />}
        </div>

        {tab === "waiting" ? (
          inReview.length === 0 ? (
            <EmptyState title="All caught up">New ads to watch and approve will show up here.</EmptyState>
          ) : (
            groups.map(({ key, items }) => {
              const { client, project } = items[0];
              return (
                <section key={key} className="mb-9">
                  <div className="section-title !mt-0">
                    <ClientMark client={client} size={22} />
                    <h2>
                      <Link href={project ? `/campaigns/${project.id}` : `/clients/${client.id}`} className="hover:text-blue-text">
                        {project?.name ?? client.name}
                      </Link>
                    </h2>
                    {project && <span>{client.name}</span>}
                  </div>
                  <div className="posts">
                    {items.map((c) => (
                      <div key={c.id} className="pickable">
                      <HoverLink href={`/creatives/${c.id}`} className="card">
                        <div className="thumb">
                          {c.latestFileId && !c.latestFileId.startsWith("DEMO") && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={driveThumbnailUrl(c.latestFileId)} alt="" loading="lazy" referrerPolicy="no-referrer" />
                          )}
                          <span className="play">
                            <span>
                              <Play size={18} fill="currentColor" className="ml-0.5" />
                            </span>
                          </span>
                          {c.versionCount > 1 && <span className="kind">V{c.versionCount}</span>}
                        </div>
                        <div className="card-body">
                          <div className="card-title">{c.title}</div>
                          <div className="card-meta">
                            Sent <Ago date={since(c)} />
                          </div>
                        </div>
                      </HoverLink>
                      <Pick ads={[{ id: c.id, status: c.status }]} name={c.title} />
                      </div>
                    ))}
                  </div>
                </section>
              );
            })
          )
        ) : rows.length === 0 ? (
          tab === "client" ? (
            <EmptyState title="Nothing is waiting for a client">Ads you approve for a client with a login wait here for their yes.</EmptyState>
          ) : (
          <EmptyState title="Nothing is being changed">Ads you ask changes on wait here until the new version arrives.</EmptyState>
          )
        ) : (
          <div className="list">
            {rows.map((c) => (
              <HoverLink key={c.id} href={`/creatives/${c.id}`} className="li">
                <Thumb fileId={c.latestFileId} />
                <span className="li-main">
                  <span className="li-title">{c.title}</span>
                  <span className="li-sub">
                    {tab === "client" ? <>Waiting for {c.client.name}</> : <>{c.client.name} · with {c.assignee?.name ?? "nobody yet"}</>} · <Ago date={c.updatedAt} />
                  </span>
                </span>
                <span className="li-acts">
                  {c.openComments > 0 && (
                    <span className="badge t-red">
                      <MessageSquare size={13} /> {c.openComments} note{c.openComments === 1 ? "" : "s"}
                    </span>
                  )}
                  <ChevronRight size={18} className="text-text-4" />
                </span>
              </HoverLink>
            ))}
          </div>
        )}
        </SelectAds>
      </div>
    </>
  );
}

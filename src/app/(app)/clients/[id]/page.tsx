import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ExternalLink, Folder, FolderOpen, Settings } from "lucide-react";
import { deleteClient, setClientArchived } from "@/app/actions";
import { foldStacks, getClient, getClientEmails, getDeliveredThisWeek, getPartners, getProjects, listCreatives, stacksOf } from "@/lib/queries";
import { canSeeClient, currentCanSee } from "@/lib/access";
import { STAGES, can, isTeamRole, selectRules, statusesFor } from "@/lib/format";
import type { Status } from "@/db/schema";
import { requireMember } from "@/lib/session";
import { openFolder } from "@/lib/folders";
import { FOLDS_COOKIE, VIEW_COOKIE, readFolds } from "@/lib/folds";
import { ClientMark, Due, EmptyState, TopBar, cx } from "@/components/ui";
import { ActionButton } from "@/components/client";
import { ClientForm } from "@/components/client-form";
import { NewCampaignButton } from "@/components/new-campaign";
import { ImportDriveButton } from "@/components/import-drive";
import { AdCard } from "@/components/ad-card";
import { Fold, Folds } from "@/components/folds";
import { SelectAds } from "@/components/select-ads";
import { FolderTiles, Tile, folderSub } from "@/components/folder-tiles";

type Params = { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; archived?: string; deleted?: string; ads?: string; show?: string }> };

export const dynamic = "force-dynamic";

const pickOf = (c: { id: number; status: Status }) => ({ id: c.id, status: c.status });
const isDone = (c: { status: string }) => c.status === "approved" || c.status === "live";

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const c = await getClient(Number((await params).id));
  return { title: c && (await currentCanSee(c.id)) ? c.name : "Client" };
}

export default async function ClientPage({ params, searchParams }: Params) {
  const me = await requireMember();
  const client = await getClient(Number((await params).id));
  if (!client || !(await canSeeClient(me, client.id))) notFound();
  const sp = await searchParams;
  const team = isTeamRole(me.role);
  // Brand & settings is ours; partners see the campaigns.
  const tab = sp.tab === "settings" && team ? "settings" : "videos";
  const showArchived = sp.archived === "1";
  const [everyCampaign, delivered, rows] = await Promise.all([getProjects(client.id, true), getDeliveredThisWeek(), listCreatives({ clientId: client.id })]);
  const campaigns = everyCampaign.filter((p) => showArchived || !p.archived);
  // Every video the client has, one shelf per campaign, newest campaign first.
  const stage = STAGES.find((f) => f.key === sp.show) ?? STAGES[0];
  const inStage = (f: (typeof STAGES)[number]) => (f.statuses.length ? rows.filter((c) => f.statuses.includes(c.status)) : rows);
  const shown = inStage(stage).sort((a, b) => b.number - a.number || a.variantLetter.localeCompare(b.variantLetter));
  const families = stacksOf(rows);
  const known = new Set(everyCampaign.map((p) => p.id));
  const loose = rows.filter((c) => !c.projectId || !known.has(c.projectId));
  const sections = [
    ...campaigns.map((p) => ({ id: p.id as number | null, campaign: p as (typeof campaigns)[number] | null, all: rows.filter((c) => c.projectId === p.id) })),
    ...(loose.length ? [{ id: null, campaign: null, all: loose }] : []),
  ]
    .map(({ all, ...s }) => {
      const { inside, folders, loose } = openFolder(shown.filter((c) => all.includes(c)));
      return { ...s, total: all.length, done: all.filter(isDone).length, waiting: all.filter((c) => c.status === "review").length, shown: inside.length, inside, folders, stacks: foldStacks(loose, families) };
    })
    .filter((s) => stage.key === "all" || s.shown > 0);
  // The videos outside folders: a taste of each campaign when there are several.
  const most = sections.length > 1 ? 6 : 40;
  // As they were left; otherwise only the newest campaign starts open.
  const jar = await cookies();
  const folds = readFolds(jar.get(FOLDS_COOKIE)?.value);
  const showing = stage.key === "all" ? "" : `show=${stage.key}`;
  const allowed = statusesFor(me);

  return (
    <>
      <TopBar
        before={<ClientMark client={client} size={38} />}
        title={client.name}
        sub={!client.archived && client.weeklyQuota > 0 ? `${delivered.get(client.id) ?? 0} of ${client.weeklyQuota} approved this week` : client.businessName !== client.name && client.businessName}
      >
        {team && !client.archived && tab === "videos" && (
          <>
            <NewCampaignButton clientId={client.id} />
            <ImportDriveButton primary opts={{ clientId: client.id }} />
          </>
        )}
      </TopBar>

      <div className={cx("content", tab === "videos" && "wide")}>
        <div className="toolbar">
          {tab === "videos" && rows.length > 0 && (
            <div className="seg">
              {STAGES.filter((f) => f.key === "all" || f.key === stage.key || inStage(f).length > 0).map((f) => (
                <Link key={f.key} href={f.key === "all" ? `/clients/${client.id}` : `/clients/${client.id}?show=${f.key}`} className={cx(f.key === stage.key && "on")}>
                  {f.label} <span className="n">{inStage(f).length}</span>
                </Link>
              ))}
            </div>
          )}
          {tab === "settings" && (
            <Link href={`/clients/${client.id}`} className="btn sm">
              <ArrowLeft size={14} /> Back to videos
            </Link>
          )}
          <div className="spacer" />
          {team && tab === "videos" && (
            <>
              {client.deliveryFolderUrl && (
                <a href={client.deliveryFolderUrl} target="_blank" rel="noreferrer" className="btn sm">
                  <FolderOpen size={14} /> Drive folder
                </a>
              )}
              <Link href={`/clients/${client.id}?tab=settings`} className="btn sm">
                <Settings size={14} /> Settings
              </Link>
            </>
          )}
        </div>
        {sp.deleted && (
          <div className="flash">
            Deleted {sp.deleted}
            {Number(sp.ads) > 0 ? ` and its ${sp.ads} ad${sp.ads === "1" ? "" : "s"}` : ""}.
          </div>
        )}
        {tab === "videos" ? (
          <>
            {campaigns.length === 0 && rows.length === 0 ? (
              <EmptyState title="No videos yet" actions={team && !client.archived && <ImportDriveButton primary label="Add videos from Drive" opts={{ clientId: client.id }} />}>
                {team ? "Paste a Drive folder and it becomes a campaign." : "They'll show up here when the team starts one."}
              </EmptyState>
            ) : (
              <SelectAds key={stage.key} rules={selectRules(me)}>
              <Folds
                grid={jar.get(VIEW_COOKIE)?.value === "grid"}
                items={sections.map((s, i) => ({
                  id: s.id ?? 0,
                  open: folds.get(s.id ?? 0) ?? i === 0,
                  words: [s.campaign?.name ?? "Not in a campaign", ...new Set(s.folders.flatMap((f) => f.items.map((c) => c.folder)))].join(" "),
                }))}
              >
                {sections.map((s) => (
                  <Fold
                    key={s.id ?? 0}
                    id={s.id ?? 0}
                    faded={s.campaign?.archived}
                    card={
                      s.campaign && (
                        <Tile
                          href={`/campaigns/${s.id}${showing && `?${showing}`}`}
                          name={s.campaign.name}
                          files={s.inside.map((c) => c.latestFileId)}
                          sub={s.total === 0 ? "No ads yet" : folderSub(s.total, s.waiting, s.done)}
                          progress={s.total ? s.done / s.total : 0}
                          ads={s.inside.map(pickOf)}
                        />
                      )
                    }
                    head={
                      <>
                        <Folder size={19} className="shelf-ic" aria-hidden />
                        <span className="fold-name">{s.campaign?.name ?? "Not in a campaign"}</span>
                        <span className="fold-info">
                          {s.campaign?.archived && <span>Archived</span>}
                          {s.campaign && <Due due={s.campaign.dueDate} />}
                          {s.waiting > 0 && <span className="badge t-amber">{s.waiting} in review</span>}
                          {s.total === 0 ? (
                            <span>No ads yet</span>
                          ) : (
                            <span className="fold-done">
                              <span className="stagebar" aria-hidden>
                                <i style={{ width: `${(s.done / s.total) * 100}%` }} />
                              </span>
                              {s.done} of {s.total} approved
                            </span>
                          )}
                        </span>
                      </>
                    }
                    action={
                      s.campaign && (
                        <Link href={`/campaigns/${s.id}${showing && `?${showing}`}`} className="btn sm" aria-label={`Open ${s.campaign.name}`}>
                          Open
                        </Link>
                      )
                    }
                  >
                    {s.total === 0 && <p className="dim m-0">{team ? "Nothing here yet. Open it to add videos." : "Nothing here yet."}</p>}
                    <FolderTiles
                      folders={s.folders.map((f) => ({
                        href: `/campaigns/${s.id}?folder=${encodeURIComponent(f.path)}${showing && `&${showing}`}`,
                        name: f.name,
                        files: f.items.map((c) => c.latestFileId),
                        ads: f.items.map(pickOf),
                        sub: folderSub(f.items.length, f.items.filter((c) => c.status === "review").length, f.items.filter(isDone).length),
                      }))}
                    />
                    {s.stacks.length > 0 && (
                      <div className="posts">
                        {(s.campaign ? s.stacks.slice(0, most) : s.stacks).map(({ lead: c, stack }) => (
                          <AdCard
                            key={c.id}
                            ad={{
                              id: c.id,
                              title: c.title,
                              status: c.status,
                              versionCount: c.versionCount,
                              latestFileId: c.latestFileId,
                              openComments: c.openComments,
                              winner: team && c.winner,
                              meta: c.variantNote ? `Variation: ${c.variantNote}` : c.code,
                              stack,
                            }}
                            allowed={allowed}
                          />
                        ))}
                      </div>
                    )}
                    {s.campaign && s.stacks.length > most && (
                      <Link href={`/campaigns/${s.id}${showing && `?${showing}`}`} className="link text-[13.5px]">
                        See all {s.stacks.length}
                      </Link>
                    )}
                  </Fold>
                ))}
              </Folds>
              </SelectAds>
            )}
            {team && (
              <Link href={showArchived ? `/clients/${client.id}` : `/clients/${client.id}?archived=1`} className="dim mt-6 inline-block text-[13px] hover:text-text">
                {showArchived ? "Hide archived campaigns" : "Show archived campaigns"}
              </Link>
            )}
          </>
        ) : (
          <>
            {client.assetsFolderUrl && (
              <a href={client.assetsFolderUrl} target="_blank" rel="noreferrer" className="btn sm mb-5">
                Open {client.name}&apos;s main footage folder <ExternalLink size={12} />
              </a>
            )}
            <ClientForm client={client} email={await getClientEmails(client.id)} partners={await getPartners()} />
            <div className="settings">
              <div className={cx("s-sec", !can.manage(me) && "border-b-0")}>
                <div>
                  <h3>{client.archived ? "Archived" : "Archive"}</h3>
                  <p>
                    {client.archived
                      ? "Hidden from the sidebar and weekly targets. Restore it to work on it again."
                      : "Hides the client and its campaigns from the sidebar and weekly targets. Nothing is deleted."}
                  </p>
                </div>
                <div>
                  <ActionButton
                    variant={client.archived ? "default" : "danger"}
                    confirm={client.archived ? undefined : "Click again to archive"}
                    success={client.archived ? "Client restored" : "Client archived"}
                    action={setClientArchived.bind(null, client.id, !client.archived)}
                  >
                    {client.archived ? "Restore client" : "Archive client"}
                  </ActionButton>
                </div>
              </div>
              {can.manage(me) && (
                <div className="s-sec border-b-0">
                  <div>
                    <h3>Delete</h3>
                    <p>
                      Removes {client.name} for good, with all its campaigns, ads, versions and notes. This can&apos;t be undone; archive if you might need them again. The videos stay in Google Drive.
                    </p>
                  </div>
                  <div>
                    <ActionButton variant="danger" confirm={`Click again to delete ${client.name} for good`} action={deleteClient.bind(null, client.id)}>
                      Delete client
                    </ActionButton>
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </>
  );
}

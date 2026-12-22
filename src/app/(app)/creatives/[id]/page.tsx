import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import type { ReactNode } from "react";
import { getCreativeDetail, getMembers, getNamingOptions, getProjects, listCreatives, type CreativeRow } from "@/lib/queries";
import { requireMember } from "@/lib/session";
import { can, isTeamRole, shortDate } from "@/lib/format";
import { canSeeClient, currentCanSee, visibleClientIds } from "@/lib/access";
import type { Status } from "@/db/schema";
import { ButtonLink, StatusBadge, TopBar, cx } from "@/components/ui";
import { Workspace } from "@/components/workspace";
import { AdMenu, CreativeActions } from "@/components/creative-actions";
import { CopyButton } from "@/components/client";
import { WinnerButton } from "@/components/variations";

type Params = { params: Promise<{ id: string }>; searchParams: Promise<{ added?: string }> };

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Pick<Params, "params">): Promise<Metadata> {
  const d = await getCreativeDetail(Number((await params).id));
  return { title: d && (await currentCanSee(d.creative.clientId)) ? `${d.creative.code} ${d.creative.title}` : "Not found" };
}

/** An ad as a partner may have it. */
const withoutInternal = (c: CreativeRow): CreativeRow => ({
  ...c,
  winner: false,
  winnerNote: "",
  adSetNote: "",
  client: { ...c.client, notes: "", defaultBrief: "", assetsFolderUrl: "", deliveryFolderUrl: "" },
});

const STEPS = ["To do", "Editing", "In review", "Ready to launch", "Live"];
const STEP_OF: Record<Status, number> = { brief: 0, editing: 1, revisions: 1, review: 2, approved: 3, live: 4 };

export default async function CreativePage({ params, searchParams }: Params) {
  const me = await requireMember();
  const id = Number((await params).id);
  if (!id) notFound();
  const [detail, team, naming] = await Promise.all([getCreativeDetail(id), getMembers(), getNamingOptions()]);
  if (!detail || !(await canSeeClient(me, detail.creative.clientId))) notFound();
  const isTeam = isTeamRole(me.role);
  // Everything below reaches the browser: partners don't get our internal notes or history.
  const c = isTeam ? detail.creative : withoutInternal(detail.creative);
  const family = isTeam ? detail.family : detail.family.map(withoutInternal);
  const { versions, comments } = detail;
  const activity = isTeam ? detail.activity : [];
  const added = Number((await searchParams).added) || 0;
  const campaigns = isTeam ? (await getProjects({ clientId: c.clientId })).map((p) => ({ id: p.id, name: p.name })) : [];

  const latest = versions[0] ?? null;
  const n = latest?.number ?? 0;
  const editorName = c.assignee?.name ?? "the editor";
  // Who approves this ad: the client's partner (white label), or our admin for a direct client.
  const partner = c.client.partnerId ? team.find((m) => m.id === c.client.partnerId && m.role === "reviewer") : undefined;
  const reviewerName = (partner ?? team.find((m) => m.role === "admin"))?.name ?? "an admin";
  const isReviewer = me.role === "reviewer" || (me.role === "admin" && !partner);
  const buyerName = team.find((m) => m.role === "media_buyer")?.name ?? "the media buyer";
  const isEditor = can.edit(me.role);
  const draft = !!latest && latest.status === "draft";

  // One sentence that says what happens next, written for whoever is looking.
  let next: ReactNode;
  switch (c.status) {
    case "brief":
    case "editing":
      if (!latest) next = isEditor ? <>Read the brief, then <b>add the first version</b>.</> : <>{editorName} hasn&apos;t uploaded a version yet.</>;
      else if (draft)
        next = isEditor ? (
          <>When V{n} is ready, <b>send it for review</b>.</>
        ) : (
          <>{editorName} is finishing V{n}.</>
        );
      else next = <>{editorName} is working on the next version.</>;
      break;
    case "revisions":
      next = isEditor ? (
        <>{reviewerName} asked for changes. Fix the notes, then <b>add V{n + 1}</b> under the video.</>
      ) : (
        <>Back with {editorName} for changes.</>
      );
      break;
    case "review":
      if (isReviewer)
        next = (
          <>Watch the video. Happy with it? Approve. If not, write a note and it goes back to {editorName}.</>
        );
      else next = <>Waiting for {reviewerName} to approve V{n}.</>;
      break;
    case "approved":
      next = can.launch(me.role) ? (
        <>Copy the name into Ads Manager, publish, then <b>mark it live</b>.</>
      ) : (
        <>Approved. Waiting for {buyerName} to launch it.</>
      );
      break;
    case "live":
      next = (
        <>
          Live since {c.launchedAt ? shortDate(c.launchedAt) : "–"}
          {c.adSetNote ? ` in ${c.adSetNote}` : ""}.
        </>
      );
      break;
  }

  const stepNow = STEP_OF[c.status];

  // The rest of this person's review queue: this campaign first, then the longest waiting.
  const partnerIds = new Set(team.filter((m) => m.role === "reviewer").map((m) => m.id));
  const queue = isReviewer
    ? (await listCreatives({ statuses: ["review"], clientIds: await visibleClientIds(me) }))
        .filter((x) => x.id !== c.id && (me.role === "reviewer" || !x.client.partnerId || !partnerIds.has(x.client.partnerId)))
        .sort((a, b) => Number(b.projectId === c.projectId) - Number(a.projectId === c.projectId) || +(a.submittedAt ?? a.updatedAt) - +(b.submittedAt ?? b.updatedAt))
    : [];
  const upNext = queue[0];
  const back = c.project ? `/campaigns/${c.project.id}` : isTeam ? `/clients/${c.client.id}` : "/review";

  return (
    <>
      <TopBar
        before={
          <ButtonLink href={back} variant="ghost" icon aria-label={`Back to ${c.project?.name ?? c.client.name}`} title={`Back to ${c.project?.name ?? c.client.name}`}>
            <ArrowLeft size={18} />
          </ButtonLink>
        }
        title={c.title}
        sub={[c.client.name, c.project?.name, c.code].filter(Boolean).join(" · ")}
      >
        {isTeam && (c.status === "live" || c.winner) && <WinnerButton id={c.id} winner={c.winner} />}
        <AdMenu creativeId={c.id} name={c.name} driveUrl={latest?.driveUrl} canDelete={can.create(me.role)} />
        {upNext && (
          <ButtonLink href={`/creatives/${upNext.id}`} title={upNext.title}>
            Next to review <span className="dim num">{queue.length}</span> <ArrowRight size={15} />
          </ButtonLink>
        )}
      </TopBar>

      <div className="content wide">
        {added > 0 && (
          <div className="flash">
            <Check size={16} /> {added} variation{added === 1 ? "" : "s"} added. {added === 1 ? "It's" : "They're"} below the video.
          </div>
        )}
        <Workspace
          key={versions.map((v) => v.id).join(",")}
          c={c}
          me={me}
          team={isTeam ? team.filter((m) => isTeamRole(m.role)) : []}
          campaigns={campaigns}
          isReviewer={isReviewer}
          naming={{ format: naming.format, angle: naming.angle, hook: naming.hook }}
          versions={versions}
          comments={comments}
          activity={activity}
          family={family}
          canUpload={isEditor}
          isTeam={isTeam}
          decide={
            <section className="panel decide" aria-label="Where this ad is">
              <StatusBadge status={c.status} />
              <div className="track" title={STEPS.map((l, i) => (i === stepNow ? `[${l}]` : l)).join("  ›  ")}>
                {STEPS.map((l, i) => (
                  <i key={l} className={cx(i < stepNow && "done", i === stepNow && (c.status === "revisions" ? "warn" : "now"))} />
                ))}
              </div>
              <div className="next">{next}</div>
              <CreativeActions
                creativeId={c.id}
                status={c.status}
                latestNumber={n}
                latestIsDraft={draft}
                canEdit={isEditor}
                isReviewer={isReviewer}
                approveFor={me.role === "admin" ? partner?.name : undefined}
                canLaunch={can.launch(me.role)}
              />
              {c.status === "approved" && isTeam && (
                <div className="adname mt-3">
                  <span>{c.name}</span>
                  <CopyButton text={c.name} />
                </div>
              )}
            </section>
          }
        />
      </div>
    </>
  );
}

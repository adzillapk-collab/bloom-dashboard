import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Fragment, type ReactNode } from "react";
import { getCreativeDetail, getMembers, getNamingOptions, getProjects, type CreativeRow } from "@/lib/queries";
import { requireMember } from "@/lib/session";
import { can, isTeamRole, shortDate } from "@/lib/format";
import { canSeeClient, currentCanSee } from "@/lib/access";
import type { Status } from "@/db/schema";
import { ButtonLink, StatusBadge, Tag, TopBar, cx } from "@/components/ui";
import { Workspace } from "@/components/workspace";
import { CreativeActions } from "@/components/creative-actions";
import { WinnerBar } from "@/components/variations";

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
      if (!latest) next = isEditor ? <>Read the brief, then <b>upload the first version</b>.</> : <>{editorName} hasn&apos;t uploaded a version yet.</>;
      else if (draft)
        next = isEditor ? (
          <>When V{n} is ready, <b>submit it for review</b>.</>
        ) : (
          <>{editorName} is finishing V{n}.</>
        );
      else next = <>{editorName} is working on the next version.</>;
      break;
    case "revisions":
      next = isEditor ? (
        <>{reviewerName} asked for changes. <b>Fix the open notes and upload V{n + 1}</b>.</>
      ) : (
        <>Back with {editorName} for changes.</>
      );
      break;
    case "review":
      if (isReviewer)
        next = (
          <>
            Watch V{n}. <b>Approve it</b>, or <b>leave a note</b> and it goes back to {editorName}.
          </>
        );
      else next = <>Waiting for {reviewerName} to approve V{n}.</>;
      break;
    case "approved":
      next = can.launch(me.role) ? (
        <>Copy the ad name into Ads Manager, then <b>mark it as live</b>.</>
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

  return (
    <>
      <TopBar
        before={
          <ButtonLink
            href={c.project ? `/campaigns/${c.project.id}` : isTeam ? `/clients/${c.client.id}` : "/review"}
            variant="ghost"
            icon
            aria-label={`Back to ${c.project?.name ?? c.client.name}`}
            title={`Back to ${c.project?.name ?? c.client.name}`}
          >
            <ArrowLeft size={15} />
          </ButtonLink>
        }
        title={
          <span className="flex items-center gap-2">
            <Tag>{c.code}</Tag>
            {c.title}
          </span>
        }
        sub={
          <span className="inline-flex items-center gap-2">
            {c.client.name}
            {c.project && (
              <>
                {" · "}
                <Link href={`/campaigns/${c.project.id}`} className="hover:text-text">
                  {c.project.name}
                </Link>
              </>
            )}
            <StatusBadge status={c.status} />
          </span>
        }
      >
        {isTeam && (c.status === "live" || c.winner) && <WinnerBar key={c.winnerNote} c={c} />}
        <CreativeActions
          creativeId={c.id}
          status={c.status}
          latestNumber={n}
          latestIsDraft={draft}
          canEdit={isEditor}
          canReview={can.review(me.role)}
          canLaunch={can.launch(me.role)}
          canDelete={can.create(me.role)}
        />
      </TopBar>

      <div className="content wide">
        {added > 0 && (
          <div className="box mb-4 text-[12.5px] text-green">
            Added {added} variation{added === 1 ? "" : "s"}. {added === 1 ? "It's" : "They're"} under Variations, below the video.
          </div>
        )}
        <div className="steps">
          {STEPS.map((label, i) => {
            const warn = i === 1 && c.status === "revisions";
            const state = i < stepNow ? "done" : i === stepNow ? "now" : "";
            return (
              <Fragment key={label}>
                {i > 0 && <span className={cx("step-line", i <= stepNow && "done")} />}
                <span className={cx("step", state, warn && "warn")}>
                  <span className="n">{i < stepNow ? "✓" : i + 1}</span>
                  <span className="lab">{warn ? "Changes requested" : label}</span>
                </span>
              </Fragment>
            );
          })}
          <span className="next">{next}</span>
        </div>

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
        />
      </div>
    </>
  );
}

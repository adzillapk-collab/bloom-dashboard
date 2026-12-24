import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import type { ReactNode } from "react";
import { getCreativeDetail, getCreativeTitle, getMembers, getNamingOptions, getOpenCampaigns, nextToReview, type CreativeRow } from "@/lib/queries";
import { requireMember } from "@/lib/session";
import { appOrigin } from "@/lib/google";
import { can, isTeamRole, shortDate } from "@/lib/format";
import { canSeeClient, clientSignsOff, currentCanSee, visibleClientIds } from "@/lib/access";
import type { Status } from "@/db/schema";
import { ButtonLink, StatusBadge, TopBar, cx } from "@/components/ui";
import { Workspace } from "@/components/workspace";
import { AdMenu, CreativeActions } from "@/components/creative-actions";
import { CopyButton } from "@/components/client";
import { ActiveClient } from "@/components/active-client";
import { Crumbs } from "@/components/crumbs";
import { VariationStrip } from "@/components/variation-strip";
import { WinnerButton } from "@/components/variations";

type Params = { params: Promise<{ id: string }>; searchParams: Promise<{ added?: string }> };

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Pick<Params, "params">): Promise<Metadata> {
  const c = await getCreativeTitle(Number((await params).id) || 0);
  return { title: c && (await currentCanSee(c.clientId)) ? `${c.code} ${c.title}` : "Not found" };
}

/** An ad as a partner may have it. */
const withoutInternal = (c: CreativeRow): CreativeRow => ({
  ...c,
  winner: false,
  winnerNote: "",
  adSetNote: "",
  client: { ...c.client, notes: "", defaultBrief: "", assetsFolderUrl: "", deliveryFolderUrl: "" },
});

const STEP_OF: Record<Status, string> = { brief: "To do", editing: "Editing", revisions: "Editing", review: "In review", client_review: "With client", approved: "Ready to launch", live: "Live" };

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

  const latest = versions[0] ?? null;
  const n = latest?.number ?? 0;
  const editorName = c.assignee?.name ?? "the editor";
  // Who approves this ad: the client's partner (white label), or our creative director for a direct client.
  const partner = c.client.partnerId ? team.find((m) => m.id === c.client.partnerId && m.role === "reviewer") : undefined;
  const reviewerName = (partner ?? team.find((m) => m.role === "creative_director") ?? team.find(can.manage))?.name ?? "an admin";
  const isReviewer = me.role === "reviewer" || (can.review(me) && !partner);
  const buyerName = team.find((m) => m.role === "media_buyer")?.name ?? "the media buyer";
  const isEditor = can.edit(me);
  // A direct client with a login approves after our admin does.
  const [campaigns, signsOff, upNext] = await Promise.all([
    isTeam ? getOpenCampaigns(c.clientId) : [],
    !partner && clientSignsOff(c.clientId),
    // The rest of this person's review queue: this campaign first, then the longest waiting.
    isReviewer ? visibleClientIds(me).then((ids) => nextToReview(c, ids, me.role !== "reviewer")) : null,
  ]);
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
          <>Watch the video. Happy with it? Approve{signsOff && <>, and {c.client.name} gets to see it</>}. If not, write a note and it goes back to {editorName}.</>
        );
      else next = <>Waiting for {reviewerName} to approve V{n}.</>;
      break;
    case "client_review":
      next = <>We approved V{n}. Now it&apos;s waiting for <b>{c.client.name}</b> to approve it.</>;
      break;
    case "approved":
      next = can.launch(me) ? (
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

  const steps = ["To do", "Editing", "In review", ...(signsOff || c.status === "client_review" ? ["With client"] : []), "Ready to launch", "Live"];
  const stepNow = steps.indexOf(STEP_OF[c.status]);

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
        sub={<Crumbs client={c.client} campaign={c.project} folder={c.folder} last={c.code} />}
      >
        {isTeam && (c.status === "live" || c.winner) && <WinnerButton id={c.id} winner={c.winner} />}
        <AdMenu creativeId={c.id} name={c.name} driveUrl={latest?.driveUrl} canDelete={can.create(me)} />
        {upNext && (
          <ButtonLink href={`/creatives/${upNext.id}`} title={upNext.title}>
            Next to review <span className="dim num">{upNext.waiting}</span> <ArrowRight size={15} />
          </ButtonLink>
        )}
      </TopBar>

      <div className="content wide">
        <ActiveClient id={c.clientId} />
        {added > 0 && (
          <div className="flash">
            <Check size={16} /> {added} variation{added === 1 ? "" : "s"} added. {added === 1 ? "It's" : "They're"} above the video.
          </div>
        )}
        <VariationStrip family={family} current={c.id} />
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
          clientLink={isTeam && signsOff && ["client_review", "approved", "live"].includes(c.status) ? `${await appOrigin()}/client/ads/${c.id}` : undefined}
          privateNotes={signsOff}
          decide={
            <section key="decide" className="panel decide" aria-label="Where this ad is">
              <StatusBadge status={c.status} />
              <div className="track" title={steps.map((l, i) => (i === stepNow ? `[${l}]` : l)).join("  ›  ")}>
                {steps.map((l, i) => (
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
                clientName={isTeam && can.manage(me) ? c.client.name : undefined}
                approveFor={can.manage(me) ? partner?.name : undefined}
                canLaunch={can.launch(me)}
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

"use client";

import { Fragment, useActionState, useMemo, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { Clock, Pencil } from "lucide-react";
import type { Client, Comment, Member, Project, Version } from "@/db/schema";
import type { CreativeRow } from "@/lib/queries";
import {
  addComment,
  addVersion,
  deleteComment,
  toggleCommentResolved,
  updateCreative,
  updateDetails,
} from "@/app/actions";
import { formatTimestamp, shortDate } from "@/lib/format";
import { CopyButton, SubmitButton, Tabs, useActionFeedback, useToast } from "./client";
import { Ago, Avatar, Button, Field, Input, Select, Textarea, cx } from "./ui";
import { DrivePlayer } from "./drive-player";
import { ImportDriveButton } from "./import-drive";
import { Variations } from "./variations";

type CommentRow = Comment & { author: Member | null };
type ActivityRow = { id: number; message: string; createdAt: Date; actor: Member | null };
type Naming = { format: string[]; angle: string[]; hook: string[] };

function parseTime(input: string): number | null {
  const t = input.trim();
  if (!t) return null;
  const parts = t.split(":").map(Number);
  if (parts.some((p) => !Number.isFinite(p))) return null;
  return parts.length === 2 ? parts[0] * 60 + parts[1] : parts[0];
}

/** Video on the left, what to do and the notes on the right, everything else in tabs underneath. */
export function Workspace(props: {
  c: CreativeRow;
  me: Member;
  team: Member[];
  naming: Naming;
  versions: Version[];
  comments: CommentRow[];
  activity: ActivityRow[];
  family: CreativeRow[];
  canUpload: boolean;
  /** The panel that says where the ad is and what to do next. */
  decide: ReactNode;
  /** Our team. Partners watch, note and approve; they don't edit the brief or add variations. */
  isTeam: boolean;
  /** This person approves this ad, so their note sends it back. */
  isReviewer: boolean;
  /** Open campaigns of this client, to put a planned variation in. */
  campaigns: Pick<Project, "id" | "name">[];
}) {
  const { c, me, versions, comments } = props;
  const latest = versions[0] ?? null;
  const [versionId, setVersionId] = useState<number | undefined>(latest?.id);
  const version = versions.find((v) => v.id === versionId) ?? latest;


  const versionComments = useMemo(
    () =>
      comments
        .filter((cm) => cm.versionId === version?.id || (!cm.versionId && version?.id === latest?.id))
        .sort((a, b) => (a.timestampSec ?? 1e9) - (b.timestampSec ?? 1e9) || +new Date(a.createdAt) - +new Date(b.createdAt)),
    [comments, version, latest],
  );

  const editorStage = c.status === "brief" || c.status === "editing" || c.status === "revisions";
  const openOnVersion = versionComments.filter((cm) => !cm.resolved).length;
  const earlierOpen = versions
    .filter((v) => v.id !== version?.id)
    .map((v) => ({ v, n: comments.filter((cm) => cm.versionId === v.id && !cm.resolved).length }))
    .find((x) => x.n > 0);

  const original = c.parentId ? props.family.find((f) => f.id === c.parentId) : undefined;

  const next = (latest?.number ?? 0) + 1;
  const folder = c.client.deliveryFolderUrl ? (
    <a href={c.client.deliveryFolderUrl} target="_blank" rel="noreferrer" className="link">
      {c.client.name}&apos;s Drive folder
    </a>
  ) : (
    "Google Drive"
  );

  const tabs = [
    props.isTeam && {
      key: "variations",
      label: (
        <>
          Variations {props.family.length > 1 && <span className="n">{props.family.length - 1}</span>}
        </>
      ),
      body: <Variations c={c} family={props.family} naming={props.naming} team={props.team} campaigns={props.campaigns} />,
    },
    { key: "brief", label: "Brief", body: <Brief c={c} client={c.client} team={props.team} naming={props.naming} canEdit={props.isTeam} /> },
    props.isTeam && { key: "details", label: "What's in it", body: <Details c={c} /> },
    { key: "history", label: "History", body: <History versions={versions} activity={props.activity} /> },
  ].filter((t) => !!t);

  return (
    <div className="work">
      <div className="min-w-0">
        <div className="stage">
          {version ? (
            <>
              <div className="stage-head">
                {versions.length > 1 ? (
                  <div className="seg">
                    {versions
                      .slice()
                      .reverse()
                      .map((v) => (
                        <button key={v.id} type="button" className={cx(v.id === version.id && "on")} onClick={() => setVersionId(v.id)}>
                          V{v.number}
                        </button>
                      ))}
                  </div>
                ) : (
                  <span className="dim px-2 text-[13px]">
                    V1 · <Ago date={version.createdAt} />
                  </span>
                )}
                <div className="spacer" />
                <CopyButton text={version.driveUrl} label="Copy Drive link" done="Link copied. Send it to the client." />
              </div>
              <DrivePlayer key={version.id} version={version} format={c.format} />
            </>
          ) : (
            <div className="stage-empty sky">
              <div className="uploader">
                {props.canUpload ? (
                  <>
                    <h3>Add the first version</h3>
                    <p>Put the finished video in {folder}, then paste its link here.</p>
                    <UploadForm creativeId={c.id} nextNumber={1} />
                  </>
                ) : (
                  <>
                    <h3>No video yet</h3>
                    <p className="!mb-0">{c.assignee ? `${c.assignee.name} is working on it.` : "Nobody is assigned yet."}</p>
                  </>
                )}
              </div>
            </div>
          )}
        </div>

        {version && props.canUpload && editorStage && (
          <div className="panel mt-4">
            <div className="panel-body">
              <div className="mb-3">
                <b className="font-semibold">Add V{next}</b> <span className="dim">Put it in {folder}, then paste its link.</span>
              </div>
              <UploadForm creativeId={c.id} nextNumber={next} inline />
              {c.project?.driveFolderUrl && (
                <div className="dim mt-3 flex flex-wrap items-center gap-2 text-[13px]">
                  Already in the campaign&apos;s folder?
                  <ImportDriveButton sm label="Update from Drive" opts={{ folderUrl: c.project.driveFolderUrl, projectId: c.project.id, clientId: c.clientId }} />
                </div>
              )}
            </div>
          </div>
        )}

        {original && (
          <p className="dim mt-4 px-1 text-[13px]">
            Variation of{" "}
            <Link href={`/creatives/${original.id}`} className="link">
              {original.title}
            </Link>
            {c.variantNote && `: ${c.variantNote}`}
          </p>
        )}

        <div className="panel mt-4">
          <Tabs tabs={tabs} initial={!version || editorStage || !props.isTeam ? "brief" : "variations"} />
        </div>
      </div>

      <aside className="rail">
        {props.decide}
        {version && (
          <section className="panel notes">
            <div className="panel-head">
              <h2>Notes</h2>
              <span className="sub">
                {versions.length > 1 && `V${version.number} · `}
                {openOnVersion ? `${openOnVersion} open` : versionComments.length ? "all fixed" : "none yet"}
              </span>
            </div>
            {earlierOpen && (
              <button type="button" className="link px-[18px] pt-3 text-left text-[13px]" onClick={() => setVersionId(earlierOpen.v.id)}>
                V{earlierOpen.v.number} still has {earlierOpen.n} open note{earlierOpen.n === 1 ? "" : "s"}
              </button>
            )}
            <Feedback sendsBack={props.isReviewer && version.status === "in_review"} creativeId={c.id} version={version} comments={versionComments} me={me} />
          </section>
        )}
      </aside>
    </div>
  );
}

function History({ versions, activity }: { versions: Version[]; activity: ActivityRow[] }) {
  return (
    <div className="rows">
      {versions.map((v) => (
        <div key={`v${v.id}`} className="row">
          <b className="w-7 font-semibold">V{v.number}</b>
          <span className="dim min-w-0 flex-1 truncate">{v.notes || "Added"}</span>
          <span className="dim">{shortDate(v.createdAt)}</span>
        </div>
      ))}
      {activity.map((a) => (
        <div key={a.id} className="row">
          <Avatar member={a.actor} size={22} />
          <span className="min-w-0 flex-1">
            {a.actor?.name ?? "Someone"} <span className="dim">{a.message}</span>
          </span>
          <span className="dim shrink-0 text-[13px]">
            <Ago date={a.createdAt} />
          </span>
        </div>
      ))}
      {versions.length + activity.length === 0 && <span className="dim">Nothing yet.</span>}
    </div>
  );
}

// ---------------------------------------------------------------- upload

function UploadForm({ creativeId, nextNumber, inline }: { creativeId: number; nextNumber: number; inline?: boolean }) {
  // Controlled, so a mistyped link survives an error (React resets uncontrolled forms after an action).
  const [url, setUrl] = useState("");
  const [notes, setNotes] = useState("");
  const [state, action] = useActionState(addVersion.bind(null, creativeId), undefined);
  const error = useActionFeedback(state, `V${nextNumber} added`, () => {
    setUrl("");
    setNotes("");
  });
  return (
    <form action={action}>
      <div className={inline ? "upload-row flex-wrap" : "fields"}>
        <Input
          name="driveUrl"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://drive.google.com/file/d/…"
          aria-label="Google Drive file link"
          className={inline ? "!w-auto min-w-[220px] flex-[2]" : undefined}
          required
        />
        <Input
          name="notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder={nextNumber > 1 ? "What changed? (optional)" : "Notes for the reviewer (optional)"}
          aria-label="Version notes"
          className={inline ? "!w-auto min-w-[160px] flex-1" : undefined}
        />
        <SubmitButton pendingText="Adding…" block={!inline}>
          Add V{nextNumber}
        </SubmitButton>
      </div>
      {error && <div className="err mt-2">{error}</div>}
    </form>
  );
}

// ---------------------------------------------------------------- notes

/** Notes on one version. Drive's player doesn't share its time, so the time is typed (optional). */
function Feedback({ creativeId, version, comments, me, sendsBack }: { creativeId: number; version: Version; comments: CommentRow[]; me: Member; sendsBack: boolean }) {
  const toast = useToast();
  const [draft, setDraft] = useState("");
  const [at, setAt] = useState("");
  const [showResolved, setShowResolved] = useState(true);
  const [pending, start] = useTransition();
  const resolvedCount = comments.filter((cm) => cm.resolved).length;
  const visible = comments.filter((cm) => showResolved || !cm.resolved);

  function post() {
    const ts = parseTime(at);
    if (at.trim() && ts === null) {
      toast("Type the time like 0:12 or 12", "err");
      return;
    }
    start(async () => {
      const res = await addComment(creativeId, version.id, draft, ts);
      if (res?.error) toast(res.error, "err");
      else {
        if (res?.notice) toast(res.notice);
        setDraft("");
        setAt("");
      }
    });
  }

  return (
    <div className="notes-body">
      <div className="notes-list">
        {comments.length === 0 && <div className="dim px-6 py-7 text-center text-[13px]">Pause where something&apos;s off, type that time, and say what to change.</div>}
        {visible.map((cm) => (
          <div key={cm.id} className={cx("cmt", cm.resolved && "resolved")}>
            <div className="cmt-head">
              <Avatar member={cm.author} size={22} />
              <b>{cm.author?.name ?? "Someone"}</b>
              {cm.timestampSec !== null && <span className="tc">{formatTimestamp(cm.timestampSec).replace(/\.0$/, "")}</span>}
              <span className="when">
                <Ago date={cm.createdAt} />
              </span>
            </div>
            <div className="cmt-body">{cm.body}</div>
            <div className="cmt-acts">
              <button type="button" onClick={() => start(() => toggleCommentResolved(cm.id))}>
                {cm.resolved ? "Reopen" : "Mark fixed"}
              </button>
              {(cm.authorId === me.id || me.role === "admin") && (
                <button type="button" onClick={() => start(() => deleteComment(cm.id))}>
                  Delete
                </button>
              )}
            </div>
          </div>
        ))}
        {resolvedCount > 0 && (
          <button type="button" className="dim px-[18px] py-2 text-left text-[13px] hover:text-text" onClick={() => setShowResolved((s) => !s)}>
            {showResolved ? `Hide ${resolvedCount} fixed` : `Show ${resolvedCount} fixed`}
          </button>
        )}
      </div>

      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          if (draft.trim()) post();
        }}
      >
        <div className="composer-box">
          <Textarea
            id="comment-body"
            rows={2}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && draft.trim()) {
                e.preventDefault();
                post();
              }
            }}
            placeholder="What should change?"
            aria-label="Note"
          />
          <div className="composer-foot">
            <label title="Time in the video (optional)">
              <Clock size={14} />
              <Input value={at} onChange={(e) => setAt(e.target.value)} placeholder="0:12" aria-label="Time in the video (optional)" className="!h-[30px] !w-[62px] !px-2 !text-[13px]" />
            </label>
            <div className="spacer" />
            <Button type="submit" variant="primary" sm disabled={pending || !draft.trim()} title="Ctrl + Enter">
              {pending ? "Sending…" : sendsBack ? "Send back with note" : "Add note"}
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}

// ---------------------------------------------------------------- brief

function Brief({
  c,
  client,
  team,
  naming,
  canEdit,
}: {
  c: CreativeRow;
  client: Client;
  team: Member[];
  naming: Naming;
  canEdit: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [state, action] = useActionState(updateCreative.bind(null, c.id), undefined);
  const error = useActionFeedback(state, "Brief saved", () => setEditing(false));
  const withCurrent = (list: string[], v: string) => (v && !list.includes(v) ? [v, ...list] : list);

  return (
    <>
      {!editing ? (
        <div className="fields">
          {c.brief ? <div className="prose max-w-[72ch]">{c.brief}</div> : <div className="dim">No brief written.</div>}
          <dl className="kv">
            {(
              [
                ["Editor", c.assignee?.name],
                ["Due", c.dueDate && shortDate(c.dueDate + "T00:00:00")],
                ["Service", c.service],
                ["Format", c.format],
                ["Angle", c.angle],
                ["Hook", c.hook],
                ["Change", c.variantNote],
                ["End card", client.endCardText],
                ["CTA", client.cta],
              ] as const
            )
              .filter(([, v]) => v)
              .map(([k, v]) => (
                <Fragment key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </Fragment>
              ))}
          </dl>
          {c.sourceFootage && (
            <div>
              <div className="lbl">Footage to use</div>
              <Linkified text={c.sourceFootage} />
            </div>
          )}
          {canEdit && (
            <div>
              <Button sm onClick={() => setEditing(true)}>
                <Pencil size={12} /> Edit brief
              </Button>
            </div>
          )}
        </div>
      ) : (
        <form action={action} className="fields">
          <Field label="Title" htmlFor="e-title">
            <Input id="e-title" name="title" defaultValue={c.title} required />
          </Field>
          <div className="cols">
            <Field label="Editor" htmlFor="e-assignee">
              <Select id="e-assignee" name="assigneeId" defaultValue={c.assigneeId ?? ""}>
                <option value="">Unassigned</option>
                {team.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Due date" htmlFor="e-due">
              <Input id="e-due" name="dueDate" type="date" defaultValue={c.dueDate ?? ""} />
            </Field>
          </div>
          <Field label="Service" htmlFor="e-service">
            <Select id="e-service" name="service" defaultValue={c.service}>
              <option value="">Any</option>
              {withCurrent(client.services, c.service).map((s) => (
                <option key={s}>{s}</option>
              ))}
            </Select>
          </Field>
          <div className="cols-3">
            <Field label="Format" htmlFor="e-format">
              <Select id="e-format" name="format" defaultValue={c.format}>
                {withCurrent(naming.format, c.format).map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </Select>
            </Field>
            <Field label="Angle" htmlFor="e-angle">
              <Select id="e-angle" name="angle" defaultValue={c.angle}>
                <option value="">None</option>
                {withCurrent(naming.angle, c.angle).map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </Select>
            </Field>
            <Field label="Hook" htmlFor="e-hook">
              <Select id="e-hook" name="hook" defaultValue={c.hook}>
                <option value="">None</option>
                {withCurrent(naming.hook, c.hook).map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </Select>
            </Field>
          </div>
          {c.parentId && (
            <Field label="What's different from the original" htmlFor="e-variant">
              <Input id="e-variant" name="variantNote" defaultValue={c.variantNote} />
            </Field>
          )}
          <Field label="Brief" htmlFor="e-brief">
            <Textarea id="e-brief" name="brief" rows={8} defaultValue={c.brief} />
          </Field>
          <Field label="Footage to use" htmlFor="e-source">
            <Textarea id="e-source" name="sourceFootage" rows={2} defaultValue={c.sourceFootage} />
          </Field>
          {error && <div className="err">{error}</div>}
          <div className="flex gap-2">
            <SubmitButton sm>Save brief</SubmitButton>
            <Button sm variant="ghost" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </div>
        </form>
      )}
    </>
  );
}

/** What's in the video. Filled in from Claude's file when there is one; search and the variations prompt use it. */
function Details({ c }: { c: CreativeRow }) {
  const [state, action] = useActionState(updateDetails.bind(null, c.id), undefined);
  const error = useActionFeedback(state, "Saved");
  return (
    // Keyed on the saved values, so the form shows them again after saving.
      <form key={[c.summary, c.script, c.onScreenText, ...c.tags].join("|")} action={action} className="fields">
        <div className="hint !mt-0">Lets you find this ad by what&apos;s in it, and helps Claude make variations.</div>
        <Field label="Summary" htmlFor="d-summary">
          <Textarea id="d-summary" name="summary" rows={2} defaultValue={c.summary} placeholder="What the viewer sees, and the idea" />
        </Field>
        <div className="cols">
          <Field label="Voiceover script" htmlFor="d-script">
            <Textarea id="d-script" name="script" rows={5} defaultValue={c.script} />
          </Field>
          <Field label="On-screen text" htmlFor="d-text">
            <Textarea id="d-text" name="onScreenText" rows={5} defaultValue={c.onScreenText} />
          </Field>
        </div>
        <Field label="Tags" htmlFor="d-tags">
          <Input id="d-tags" name="tags" defaultValue={c.tags.join(", ")} placeholder="before-after, drone shot, summer" />
        </Field>
        {error && <div className="err">{error}</div>}
        <div>
          <SubmitButton sm>Save</SubmitButton>
        </div>
      </form>
  );
}

function Linkified({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/\S+)/g);
  return (
    <div className="prose">
      {parts.map((p, i) =>
        /^https?:\/\//.test(p) ? (
          <a key={i} href={p} target="_blank" rel="noreferrer" className="link">
            {p.includes("drive.google.com") ? "Open Drive folder" : p}
          </a>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </div>
  );
}

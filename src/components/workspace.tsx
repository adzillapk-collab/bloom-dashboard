"use client";

import { useActionState, useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { ExternalLink, Pencil } from "lucide-react";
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
import { ActionButton, CopyButton, Section, SubmitButton, useActionFeedback, useToast } from "./client";
import { Ago, Avatar, Button, Field, Input, Select, StatusBadge, Tag, Textarea, cx } from "./ui";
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

/** Video on the left, its notes on the right; brief, ad name and history underneath. */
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

  function selectVersion(id: number) {
    setVersionId(id);
  }

  const editorStage = c.status === "brief" || c.status === "editing" || c.status === "revisions";
  const openOnVersion = versionComments.filter((cm) => !cm.resolved).length;
  const earlierOpen = versions
    .filter((v) => v.id !== version?.id)
    .map((v) => ({ v, n: comments.filter((cm) => cm.versionId === v.id && !cm.resolved).length }))
    .find((x) => x.n > 0);

  const original = c.parentId ? props.family.find((f) => f.id === c.parentId) : undefined;

  const brief = <BriefSection c={c} client={c.client} team={props.team} naming={props.naming} defaultOpen={!version || editorStage} canEdit={props.isTeam} />;

  return (
    <div className="work">
      <div className="min-w-0">
        <div className="stage">
          {version ? (
            <>
              <div className="stage-head">
                <div className="seg">
                  {versions
                    .slice()
                    .reverse()
                    .map((v) => (
                      <button key={v.id} type="button" className={cx(v.id === version.id && "on")} onClick={() => selectVersion(v.id)}>
                        <span className="mono">V{v.number}</span>
                        {v.status === "approved" && <span className="text-green">✓</span>}
                        {v.status === "changes_requested" && <span className="text-red">•</span>}
                      </button>
                    ))}
                </div>
                <span className="dim ml-1 hidden text-[12px] sm:inline">
                  {version.status === "draft" && "Not submitted yet"}
                  {version.status === "in_review" && "In review"}
                  {version.status === "approved" && "Approved"}
                  {version.status === "changes_requested" && "Changes requested"}
                  {" · "}
                  <Ago date={version.createdAt} />
                </span>
                <div className="spacer" />
                <CopyButton text={version.driveUrl} label="Copy Drive link" done="Drive link copied. Send it to the client." />
                <a href={version.driveUrl} target="_blank" rel="noreferrer" className="btn sm ghost">
                  Open in Drive <ExternalLink size={13} />
                </a>
              </div>
              <DrivePlayer key={version.id} version={version} format={c.format} />
            </>
          ) : (
            <div className="stage-empty">
              {props.canUpload ? (
                <div className="uploader">
                  <h3>Upload the first version</h3>
                  <p>
                    Export from CapCut or Premiere, upload it to{" "}
                    {c.client.deliveryFolderUrl ? (
                      <a href={c.client.deliveryFolderUrl} target="_blank" rel="noreferrer" className="link">
                        {c.client.name}&apos;s Drive folder
                      </a>
                    ) : (
                      `${c.client.name}'s Drive folder`
                    )}
                    , then paste the file&apos;s link here.
                  </p>
                  <UploadForm creativeId={c.id} nextNumber={1} />
                </div>
              ) : (
                <div className="text-center">
                  <div className="text-[14px] font-semibold">No video yet</div>
                  <div className="dim mt-1">{c.assignee ? `${c.assignee.name} hasn't uploaded a version.` : "Nobody is assigned yet."}</div>
                </div>
              )}
            </div>
          )}
        </div>

        {version && props.canUpload && editorStage && (
          <div className="panel mt-3">
            <div className="panel-body">
              <div className="mb-2 flex flex-wrap items-baseline gap-2">
                <b className="text-[12.5px] font-semibold">Upload V{(latest?.number ?? 0) + 1}</b>
                <span className="dim text-[12px]">
                  Export, upload to{" "}
                  {c.client.deliveryFolderUrl ? (
                    <a href={c.client.deliveryFolderUrl} target="_blank" rel="noreferrer" className="link">
                      the Drive folder
                    </a>
                  ) : (
                    "the Drive folder"
                  )}
                  , paste the file link.
                </span>
              </div>
              <UploadForm creativeId={c.id} nextNumber={(latest?.number ?? 0) + 1} inline />
              {c.project?.driveFolderUrl && (
                <div className="dim mt-3 flex flex-wrap items-center gap-2 text-[12px]">
                  Already exported V{(latest?.number ?? 0) + 1} into the campaign&apos;s Drive folder?
                  <ImportDriveButton
                    label="Update from Drive"
                    opts={{ folderUrl: c.project.driveFolderUrl, projectId: c.project.id, clientId: c.clientId }}
                  />
                </div>
              )}
            </div>
          </div>
        )}

        {original && (
          <div className="box mt-3 text-[12.5px]">
            Variation of{" "}
            <Link href={`/creatives/${original.id}`} className="link">
              {original.code} · {original.title}
            </Link>
            {c.variantNote && (
              <>
                . <b className="font-medium">What&apos;s different:</b> {c.variantNote}
              </>
            )}
          </div>
        )}

        {props.isTeam && <Variations c={c} family={props.family} naming={props.naming} team={props.team} campaigns={props.campaigns} />}

        <div className="panel mt-3">
          {version && brief}
          {props.isTeam && <DetailsSection c={c} />}
          {props.isTeam && <Section title="Ad name" defaultOpen={c.status === "approved"}>
            <div className="adname mb-3">
              <span>{c.name}</span>
              <CopyButton text={c.name} />
            </div>
            <div className="hint mb-3 !mt-0">CREATIVEID_FORMAT_ANGLE_HOOK_VERSION. Change the parts by editing the brief.</div>
          </Section>}

          <Section title="History" defaultOpen={false} aside={`${versions.length} version${versions.length === 1 ? "" : "s"}`}>
            {versions.length > 0 && (
              <div className="rows mb-3">
                {versions.map((v) => (
                  <div key={v.id} className="row">
                    <span className="mono w-7 font-medium">V{v.number}</span>
                    <span className="dim min-w-0 flex-1 truncate">{v.notes || "No notes"}</span>
                    <span className="dim">{shortDate(v.createdAt)}</span>
                  </div>
                ))}
              </div>
            )}
            <div className="rows">
              {props.activity.map((a) => (
                <div key={a.id} className="row !items-start !py-2">
                  <Avatar member={a.actor} size={18} />
                  <span className="min-w-0 flex-1">
                    <span className="text-text">{a.actor?.name ?? "Someone"}</span> <span className="dim">{a.message}</span>
                  </span>
                  <span className="dim shrink-0 text-[11px]">
                    <Ago date={a.createdAt} />
                  </span>
                </div>
              ))}
            </div>
          </Section>
        </div>
      </div>

      {/* Right column: the notes for the version on screen. Before any upload, the brief sits here instead. */}
      <aside className="notes panel">
        {version ? (
          <>
            <div className="panel-head">
              <h2>Notes · V{version.number}</h2>
              <span className={cx("sub", openOnVersion > 0 && "!text-amber")}>
                {openOnVersion ? `${openOnVersion} open` : versionComments.length ? "All fixed" : "None yet"}
              </span>
            </div>
            {earlierOpen && earlierOpen.v.id !== version.id && (
              <button type="button" className="box m-3 mb-0 text-left text-[12px]" onClick={() => selectVersion(earlierOpen.v.id)}>
                <span className="text-amber">V{earlierOpen.v.number} has {earlierOpen.n} open note{earlierOpen.n === 1 ? "" : "s"}.</span>{" "}
                <span className="link">Show them</span>
              </button>
            )}
            <Feedback sendsBack={props.isReviewer && version.status === "in_review"} creativeId={c.id} version={version} comments={versionComments} me={me} />
          </>
        ) : (
          brief
        )}
      </aside>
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
        {comments.length === 0 && (
          <div className="dim px-4 py-6 text-center text-[12px]">
            No notes on V{version.number} yet.
            <br />
            Pause the video, note the time it shows, and write what to change.
          </div>
        )}
        {visible.map((cm) => (
          <div key={cm.id} className={cx("cmt", cm.resolved && "resolved")}>
            <div className="cmt-head">
              <Avatar member={cm.author} size={18} />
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
          <button type="button" className="dim px-4 py-2 text-left text-[11.5px] hover:text-text" onClick={() => setShowResolved((s) => !s)}>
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
        <Textarea
          id="comment-body"
          rows={3}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && draft.trim()) {
              e.preventDefault();
              post();
            }
          }}
          placeholder="What should change?"
        />
        <div className="composer-foot">
          <label className="!gap-2">
            <span>At</span>
            <Input value={at} onChange={(e) => setAt(e.target.value)} placeholder="0:12" aria-label="Time in the video (optional)" className="!h-[26px] !w-16 mono" />
          </label>
          <span className="dim text-[11px]">optional</span>
          <div className="spacer" />
          <Button type="submit" variant="primary" sm disabled={pending || !draft.trim()}>
            {pending ? "Posting…" : "Add note"}
          </Button>
        </div>
        <div className="kbd">
          {sendsBack ? "Adding a note sends this version back to the editor. " : ""}Ctrl + Enter to post
        </div>
      </form>
    </div>
  );
}

// ---------------------------------------------------------------- brief

function BriefSection({
  c,
  client,
  team,
  naming,
  defaultOpen,
  canEdit,
}: {
  c: CreativeRow;
  client: Client;
  team: Member[];
  naming: Naming;
  defaultOpen: boolean;
  canEdit: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [state, action] = useActionState(updateCreative.bind(null, c.id), undefined);
  const error = useActionFeedback(state, "Brief saved", () => setEditing(false));
  const withCurrent = (list: string[], v: string) => (v && !list.includes(v) ? [v, ...list] : list);

  return (
    <Section title="Brief" aside={c.service || undefined} defaultOpen={defaultOpen}>
      {!editing ? (
        <div className="fields">
          <dl className="kv">
            <dt>Editor</dt>
            <dd>{c.assignee?.name ?? "Unassigned"}</dd>
            <dt>Due</dt>
            <dd>{c.dueDate ? shortDate(c.dueDate + "T00:00:00") : "No date"}</dd>
            <dt>Format</dt>
            <dd>{c.format || "–"}</dd>
            <dt>Angle</dt>
            <dd>{c.angle || "–"}</dd>
            <dt>Hook</dt>
            <dd>{c.hook || "–"}</dd>
            {c.variantNote && (
              <>
                <dt>Change</dt>
                <dd>{c.variantNote}</dd>
              </>
            )}
          </dl>
          {c.brief ? <div className="prose">{c.brief}</div> : <div className="dim">No brief written.</div>}
          {c.sourceFootage && (
            <div>
              <div className="lbl">Footage to use</div>
              <Linkified text={c.sourceFootage} />
            </div>
          )}
          {(client.endCardText || client.cta) && (
            <div className="box text-[12px]">
              {client.endCardText && (
                <div>
                  <span className="dim">End card:</span> {client.endCardText}
                </div>
              )}
              {client.cta && (
                <div>
                  <span className="dim">CTA:</span> {client.cta}
                </div>
              )}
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
    </Section>
  );
}

/** What's in the video. Filled in from Claude's file when there is one; search and the variations prompt use it. */
function DetailsSection({ c }: { c: CreativeRow }) {
  const [state, action] = useActionState(updateDetails.bind(null, c.id), undefined);
  const error = useActionFeedback(state, "Saved");
  const empty = !c.summary && !c.script && !c.onScreenText;
  return (
    <Section title="What's in this ad" defaultOpen={false} aside={empty ? "Empty" : undefined}>
      {/* Keyed on the saved values, so the form shows them again after saving. */}
      <form key={[c.summary, c.script, c.onScreenText, ...c.tags].join("|")} action={action} className="fields">
        <div className="hint !mt-0">Makes the ad findable by what&apos;s in it, and gives Claude what it needs to make variations.</div>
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
    </Section>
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

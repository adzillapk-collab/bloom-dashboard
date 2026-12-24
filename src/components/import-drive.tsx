"use client";

import { createContext, useActionState, useCallback, useContext, useEffect, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, FileText, Folder, FolderDown, FolderOpen, Sparkles } from "lucide-react";
import type { Member } from "@/db/schema";
import { clientAds, importVideos, lookupVideos, type VideoPreview } from "@/app/actions";
import { copyText } from "@/lib/copy";
import { can, formatTimestamp } from "@/lib/format";
import { folderIn, shouldRefile } from "@/lib/folders";
import { suggestTarget } from "@/lib/match";
import { DETAILS_FILE, claudePrompt } from "@/lib/details";
import { useActiveClient } from "./active-client";
import { Drawer, SubmitButton, useToast } from "./client";
import type { FormCampaign, FormClient } from "./new-creative";
import { Button, Field, Input, Select, Tag, Textarea, cx } from "./ui";

type Data = { clients: FormClient[]; team: Member[]; projects: FormCampaign[]; naming: { angle: string[]; hook: string[] } };
type OpenOpts = {
  folderUrl?: string;
  projectId?: number;
  clientId?: number;
  /** Opened from an ad's Variations: every new video defaults to a variation of it. */
  variationOf?: { id: number; code: string; title: string };
};

const Ctx = createContext<(opts?: OpenOpts) => void>(() => {});

const DataCtx = createContext<Data | null>(null);

export const useImportDrive = () => useContext(Ctx);

export function ImportDriveProvider({ data, children }: { data: Data; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [opts, setOpts] = useState<OpenOpts>({});
  const [session, setSession] = useState(0);
  const openDrawer = useCallback((o: OpenOpts = {}) => {
    setOpts(o);
    setSession((s) => s + 1); // fresh form every time
    setOpen(true);
  }, []);
  return (
    <Ctx.Provider value={openDrawer}>
      <DataCtx.Provider value={data}>{children}</DataCtx.Provider>
      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        title={opts.variationOf ? `Add variations of ${opts.variationOf.code}` : "Add videos"}
        sub={
          opts.variationOf
            ? `Each video becomes a variation of "${opts.variationOf.title}", linked to it.`
            : "Paste a Google Drive folder or video links."
        }
      >
        {session > 0 && <ImportForm key={session} data={data} opts={opts} onCancel={() => setOpen(false)} />}
      </Drawer>
    </Ctx.Provider>
  );
}

export function ImportDriveButton({
  label = "Add videos",
  block,
  sm,
  opts,
  primary,
}: {
  label?: string;
  block?: boolean;
  sm?: boolean;
  opts?: OpenOpts;
  primary?: boolean;
}) {
  const open = useImportDrive();
  return (
    <Button variant={primary ? "primary" : "default"} block={block} sm={sm} onClick={() => open(opts)} title="Add finished videos from Google Drive: a folder, or single files">
      <FolderDown size={14} />
      <span className="lab">{label}</span>
    </Button>
  );
}

const PROMPT_TITLE = `Copy the Claude prompt. Paste it in the chat where you make the ads: Claude then writes ${DETAILS_FILE} for the Drive folder.`;

/** Copies the prompt that goes with the ads you make in Claude, with the client's services in it. */
function useCopyPrompt() {
  const data = useContext(DataCtx);
  const toast = useToast();
  return async (clientId?: number | null) => {
    if (!data) return;
    const services = data.clients.find((c) => c.id === clientId)?.services ?? [];
    await copyText(claudePrompt({ angles: data.naming.angle, hooks: data.naming.hook, services }));
    toast("Prompt copied. Paste it into Claude.");
  };
}

/** In the sidebar of every page. On a client's, campaign's or ad's page it's for that client. */
export function SidePrompt() {
  const copy = useCopyPrompt();
  const data = useContext(DataCtx);
  const pathname = usePathname();
  const fromPage = useActiveClient();
  const id = (kind: string) => Number(pathname.match(new RegExp(`^/${kind}/(\\d+)`))?.[1]) || null;
  const clientId = id("clients") ?? data?.projects.find((p) => p.id === id("campaigns"))?.clientId ?? fromPage;
  return (
    <button type="button" className="btn block side-prompt" title={PROMPT_TITLE} aria-label="Copy Claude prompt" onClick={() => copy(clientId)}>
      <Sparkles size={16} />
      <span className="lab">Copy Claude prompt</span>
    </button>
  );
}

type Row = NonNullable<VideoPreview["source"]>["videos"][number];

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

function ImportForm({ data, opts, onCancel }: { data: Data; opts: OpenOpts; onCancel: () => void }) {
  const original = opts.variationOf;
  const [links, setLinks] = useState(opts.folderUrl ?? "");
  const [pasted, setPasted] = useState("");
  const [preview, setPreview] = useState<VideoPreview | null>(null);
  const [looking, startLook] = useTransition();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [clientId, setClientId] = useState<number | undefined>(opts.clientId ?? data.clients[0]?.id);
  /** A campaign id, "" for a new campaign, or "none". An archived campaign isn't offered. */
  const [projectId, setProjectId] = useState<string>(
    opts.projectId && data.projects.some((p) => p.id === opts.projectId) ? String(opts.projectId) : original ? "none" : "",
  );
  const [projectName, setProjectName] = useState("");
  const [assigneeId, setAssigneeId] = useState(() => String(editorsOf(data.team)[0]?.id ?? ""));
  const [stage, setStage] = useState<"review" | "live">("review");
  /** Per new file: "new", "version:<id>" or "variation:<id>". Unset = use the suggestion. */
  const [asMap, setAsMap] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [state, action] = useActionState(importVideos, undefined);

  function look(text = links) {
    if (!text.trim()) return;
    startLook(async () => {
      const res = await lookupVideos(text, pasted, clientId);
      setPreview(res);
      if (!res.source) return;
      // Tick everything that isn't in the hub yet.
      setPicked(new Set(res.source.videos.filter((v) => !v.existing).map((v) => v.id)));
      setAsMap({});
      setProjectName(res.source.name);
      if (original || opts.projectId) return;
      if (res.project && data.projects.some((p) => p.id === res.project!.id)) {
        if (res.project.clientId !== clientId) {
          setClientId(res.project.clientId);
          setPreview({ ...res, ads: await clientAds(res.project.clientId) });
        }
        setProjectId(String(res.project.id));
      } else if (!res.source.folderId) {
        setProjectId("none"); // Loose videos don't need a campaign.
      }
    });
  }

  // Opened from a campaign's "Update from Drive": read the folder straight away.
  useEffect(() => {
    if (opts.folderUrl) look(opts.folderUrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const source = preview?.source;
  const ads = preview?.ads ?? [];
  const details = preview?.details ?? null;
  const fresh = source?.videos.filter((v) => !v.existing) ?? [];
  const target = Number(projectId) || null;

  // Subfolders become folders in the campaign. Without a campaign there's nowhere to put them.
  const isMain = !!source?.folderId && (!target || !!preview?.mainOf?.includes(target));
  const hasFolders = !original && target !== null && ads.some((a) => a.projectId === target && a.folder);
  const folderFor = (v: Row) => (projectId === "none" || !source ? "" : folderIn(v.folder, source, { isMain, hasFolders }));
  const placed = (source?.videos ?? []).map((v) => ({ ...v, folder: folderFor(v) }));
  // Listed by full path, so nested folders aren't hidden inside each other here.
  const tree = {
    folders: [...Map.groupBy(placed.filter((v) => v.folder), (v) => v.folder)].map(([path, items]) => ({ path, items })).sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true })),
    loose: placed.filter((v) => !v.folder),
  };

  // A video already in the hub can be ticked to move its ad into the chosen campaign (never duplicated).
  const inThisProject = (v: Row) => !!v.existing && target !== null && v.existing.projectId === target;
  const selectable = (v: Row) => !v.existing || (projectId !== "none" && !inThisProject(v) && v.existing.clientId === clientId);
  const ticked = source?.videos.filter((v) => picked.has(v.id) && selectable(v)) ?? [];

  // Live ads are locked under their name, so they only take variations, never a new version.
  const originals = ads.filter((a) => !a.parentId);
  const updatable = ads
    .filter((a) => a.status !== "live" && (!original || a.id === original.id || a.parentId === original.id))
    .sort((a, b) => Number(b.status === "revisions") - Number(a.status === "revisions") || a.code.localeCompare(b.code));

  const suggested = (v: Row): string => {
    // Claude's file can name the ad it's a variation of.
    const code = details?.videos[v.id]?.variationOf;
    const named = code ? ads.find((a) => a.code.toUpperCase() === code) : undefined;
    if (named) return `variation:${named.parentId ?? named.id}`;
    const match = suggestTarget(v.name, original ? updatable : target ? ads.filter((a) => a.projectId === target && a.folder === folderFor(v)) : []);
    const ad = match ? ads.find((a) => a.id === match) : undefined;
    if (ad) return ad.status === "live" ? `variation:${ad.parentId ?? ad.id}` : `version:${ad.id}`;
    return original ? `variation:${original.id}` : "new";
  };
  const asFor = (v: Row) => asMap[v.id] ?? suggested(v);
  const isVariation = (v: Row) => asFor(v).startsWith("variation:");

  const tickedNew = ticked.filter((v) => !v.existing);
  const variationCount = tickedNew.filter(isVariation).length;
  const updateCount = tickedNew.filter((v) => asFor(v).startsWith("version:")).length;
  const newCount = tickedNew.length - updateCount - variationCount;
  const moveCount = ticked.length - tickedNew.length;
  const already = (source?.videos.length ?? 0) - fresh.length;
  // Ads whose video was moved, or its folder renamed, in Drive.
  const refileCount = placed.filter((v) => inThisProject(v) && v.existing!.isLatest && shouldRefile(v.existing!.folder, v.folder, isMain)).length;
  // Ads already in the hub that the details will fill in, even if nothing is ticked.
  const describeCount = source?.videos.filter((v) => v.existing && v.existing.clientId === clientId && details?.videos[v.id]).length ?? 0;

  const parts = [
    newCount > 0 && plural(newCount, "ad"),
    variationCount > 0 && plural(variationCount, "variation"),
    updateCount > 0 && plural(updateCount, "new version"),
    moveCount > 0 && `move ${moveCount}`,
  ].filter(Boolean);
  const submitLabel = parts.length ? `Add ${parts.join(" + ")}`.replace(/^Add move/, "Move") : refileCount > 0 ? `Sort ${plural(refileCount, "ad")} into folders` : describeCount > 0 ? `Add details to ${plural(describeCount, "ad")}` : "Add";

  const row = (v: Row) => (
    <div key={v.id} className={cx("row !items-start !py-2", !selectable(v) && "opacity-60")}>
      <input
        type="checkbox"
        id={`f-${v.id}`}
        className="cb mt-0.5"
        name="fileId"
        value={v.id}
        disabled={!selectable(v)}
        checked={selectable(v) && picked.has(v.id)}
        onChange={(e) => {
          const next = new Set(picked);
          if (e.target.checked) next.add(v.id);
          else next.delete(v.id);
          setPicked(next);
        }}
      />
      <span className="min-w-0 flex-1">
        <label htmlFor={`f-${v.id}`} className="flex min-w-0 cursor-pointer items-center gap-1.5">
          <span className="truncate text-text">{v.name}</span>
          {details?.videos[v.id] && (
            <span title={`Described in ${details.from}`} className="shrink-0 text-green">
              <FileText size={12} />
            </span>
          )}
        </label>
        {!v.existing && ads.length > 0 && (
          <span className="mt-1.5 flex items-center gap-2">
            <select
              name={`as_${v.id}`}
              value={asFor(v)}
              onChange={(e) => setAsMap((m) => ({ ...m, [v.id]: e.target.value }))}
              className="select !h-[26px] !w-auto max-w-full !text-[12px]"
              aria-label={`What ${v.name} is`}
            >
              <option value="new">New ad</option>
              <optgroup label="Variation of">
                {originals.map((a) => (
                  <option key={a.id} value={`variation:${a.id}`}>
                    Variation of {a.code} · {a.title}
                  </option>
                ))}
              </optgroup>
              {updatable.length > 0 && (
                <optgroup label="Next version of">
                  {updatable.map((a) => (
                    <option key={a.id} value={`version:${a.id}`}>
                      {a.versionCount ? `V${a.versionCount + 1} of` : "Video for"} {a.code} · {a.title}
                      {a.status === "revisions" ? " (changes requested)" : a.versionCount ? "" : " (planned)"}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
            {!original && asMap[v.id] === undefined && asFor(v) !== "new" && <span className="text-[13px] text-green">Matched</span>}
          </span>
        )}
        {!v.existing && isVariation(v) && picked.has(v.id) && (
          <Input
            name={`note_${v.id}`}
            value={notes[v.id] ?? details?.videos[v.id]?.change ?? ""}
            onChange={(e) => setNotes((m) => ({ ...m, [v.id]: e.target.value }))}
            placeholder="What's different? e.g. New hook"
            aria-label={`What's different in ${v.name}`}
            className="mt-1.5 !h-[28px] !text-[12px]"
          />
        )}
        {v.existing && (
          <span className="dim block text-[13px]">
            {v.existing.clientId !== clientId
              ? "Already in Bloom under another client"
              : inThisProject(v)
                ? "Already in this campaign"
                : selectable(v)
                  ? "Already in Bloom. Tick to move it into this campaign."
                  : "Already in Bloom"}
          </span>
        )}
      </span>
      {v.existing ? (
        <Link href={`/creatives/${v.existing.creativeId}`} className="shrink-0" onClick={onCancel} title="Open it">
          <Tag>{v.existing.code}</Tag>
        </Link>
      ) : (
        <span className="dim shrink-0 text-[13px] num">
          {v.width && v.height ? `${v.width}×${v.height}` : ""}
          {v.durationSec ? ` · ${formatTimestamp(v.durationSec).replace(/\.\d$/, "")}` : ""}
        </span>
      )}
    </div>
  );

  return (
    <form action={action} className="flex min-h-0 flex-1 flex-col">
      {original && <input type="hidden" name="variationOf" value={original.id} />}
      <div className="dw-body">
        <div className="sec">
          <div className="sec-body pt-4">
            <Field label="Google Drive link" htmlFor="imp-url" hint={`Shared as "Anyone with the link". Several videos? One link per line.`}>
              <Textarea
                id="imp-url"
                name="links"
                rows={3}
                value={links}
                autoFocus={!opts.folderUrl}
                onChange={(e) => setLinks(e.target.value)}
                onPaste={(e) => {
                  // Pasting into the empty box is the usual case: read it without another click.
                  const text = e.clipboardData.getData("text");
                  if (!links.trim() && text.includes("drive.google.com")) {
                    e.preventDefault();
                    setLinks(text);
                    look(text);
                  }
                }}
                placeholder={"https://drive.google.com/drive/folders/…\nhttps://drive.google.com/file/d/…"}
              />
            </Field>
            <div className="mt-2">
              <Button variant={source ? "default" : "primary"} onClick={() => look()} disabled={looking || !links.trim()}>
                {looking ? "Reading…" : source ? "Read again" : "Find videos"}
              </Button>
            </div>
            {preview?.error && <div className="err mt-2">{preview.error}</div>}
            <details className="more mt-4">
              <summary>
                <ChevronRight size={15} /> Made with Claude? Paste its descriptions
              </summary>
              <div className="mt-2">
                <Textarea
                  name="details"
                  rows={4}
                  value={pasted}
                  aria-label={`${DETAILS_FILE} from Claude`}
                  className="mono !text-[12.5px]"
                  onChange={(e) => setPasted(e.target.value)}
                  onBlur={() => pasted.trim() && look()}
                  placeholder={`Paste what Claude wrote as ${DETAILS_FILE}. Not needed if the file is in the folder.`}
                />
                {!original && <PromptHelp naming={data.naming} services={data.clients.find((c) => c.id === clientId)?.services ?? []} />}
              </div>
            </details>
          </div>
        </div>

        {source && (
          <>
            <div className="sec">
              <div className="sec-body pt-4">
                <div className="mb-2 flex items-center gap-2">
                  {source.folderId && <FolderOpen size={15} className="text-text-3" />}
                  <b className="min-w-0 flex-1 truncate text-[13px] font-semibold">{source.name || "Videos you linked"}</b>
                  {fresh.length > 1 && (
                    <button
                      type="button"
                      className="link bg-transparent text-[13px]"
                      onClick={() => setPicked(tickedNew.length === fresh.length ? new Set() : new Set(fresh.map((v) => v.id)))}
                    >
                      {tickedNew.length === fresh.length ? "Untick all" : "Tick all new"}
                    </button>
                  )}
                </div>
                <div className="dim mb-3 text-[13px]">
                  {plural(source.videos.length, "video")}
                  {already > 0 && ` · ${already} already in Bloom`}
                  {tree.folders.length > 0 && ` · ${tree.folders.length === 1 ? "The folder inside becomes a folder" : `The ${tree.folders.length} folders inside become folders`} in the campaign`}
                </div>
                {details && (
                  <div className={cx("mb-3 flex items-start gap-2 text-[13px]", details.error && "text-red")}>
                    <FileText size={13} className="mt-0.5 shrink-0" />
                    <span>
                      <b className="font-medium">{details.from}</b>
                      {details.error ? `: ${details.error}` : ` describes ${Object.keys(details.videos).length} of ${plural(source.videos.length, "video")}.`}
                    </span>
                  </div>
                )}
                {!details && source.videos.length > 0 && (
                  <div className="dim mb-3 flex items-start gap-2 text-[13px]">
                    <FileText size={13} className="mt-0.5 shrink-0" />
                    <span>No JSON file from Claude in here, so the ads won&apos;t have descriptions. Add {DETAILS_FILE} to the folder and click Read again, or paste it above.</span>
                  </div>
                )}
                {source.videos.length === 0 ? (
                  <div className="emptystate !py-6">
                    <b>No videos in this folder</b>
                    Or in any folder inside it.
                  </div>
                ) : (
                  <div className="rows" key={source.folderId}>
                    {tree.folders.map((f) => {
                      const canTick = f.items.filter(selectable);
                      const on = canTick.filter((v) => picked.has(v.id)).length;
                      return (
                        <details key={f.path} className="more imp-folder" open={source.videos.length <= 12}>
                          <summary className="row">
                            <input
                              type="checkbox"
                              className="cb"
                              aria-label={`Add everything in ${f.path}`}
                              disabled={canTick.length === 0}
                              checked={on > 0 && on === canTick.length}
                              ref={(el) => {
                                if (el) el.indeterminate = on > 0 && on < canTick.length;
                              }}
                              onChange={(e) => {
                                const next = new Set(picked);
                                for (const v of canTick) {
                                  if (e.target.checked) next.add(v.id);
                                  else next.delete(v.id);
                                }
                                setPicked(next);
                              }}
                            />
                            <Folder size={17} className="shelf-ic" aria-hidden />
                            <b className="min-w-0 flex-1 truncate font-medium text-text">{f.path}</b>
                            <span className="dim num">{plural(f.items.length, "video")}</span>
                            <ChevronRight size={15} />
                          </summary>
                          <div className="pl-[28px]">{f.items.map(row)}</div>
                        </details>
                      );
                    })}
                    {tree.loose.map(row)}
                  </div>
                )}
              </div>
            </div>

            <div className="sec">
              <div className="sec-body pt-4">
                <div className="fields">
                  <div className="cols">
                    {original ? (
                      <input type="hidden" name="clientId" value={clientId} />
                    ) : (
                      <Field label="Client" htmlFor="imp-client">
                        <Select
                          id="imp-client"
                          name="clientId"
                          value={clientId ?? ""}
                          onChange={(e) => {
                            const id = Number(e.target.value);
                            setClientId(id);
                            setProjectId((p) => (p === "none" ? p : ""));
                            setAsMap({});
                            startLook(async () => {
                              const list = await clientAds(id);
                              setPreview((p) => (p ? { ...p, ads: list } : p));
                            });
                          }}
                        >
                          {data.clients.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </Select>
                      </Field>
                    )}
                    <Field label="Campaign" htmlFor="imp-project" hint={projectId === "none" && source.videos.some((v) => v.folder) ? "Pick a campaign to keep the folders." : undefined}>
                      <Select id="imp-project" name="projectId" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                        <option value="none">No campaign</option>
                        <option value="">New campaign…</option>
                        {data.projects
                          .filter((p) => p.clientId === clientId)
                          .map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                      </Select>
                    </Field>
                  </div>
                  {projectId === "" && (
                    <Field label="Campaign name" htmlFor="imp-name">
                      <Input id="imp-name" name="projectName" value={projectName} required onChange={(e) => setProjectName(e.target.value)} />
                    </Field>
                  )}
                  <details className="more">
                    <summary>
                      <ChevronRight size={15} /> {stage === "live" ? "Already live" : "Goes to review"}
                      {assigneeId && `, changes go to ${data.team.find((m) => String(m.id) === assigneeId)?.name}`}
                    </summary>
                    <div className="mt-3">
                  <div className="cols">
                    <Field label="Editor" htmlFor="imp-editor" hint="Gets it back if changes are requested.">
                      <Select id="imp-editor" name="assigneeId" value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)}>
                        <option value="">Unassigned</option>
                        {editorsOf(data.team).map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Field
                      label="Where are they now?"
                      htmlFor="imp-stage"
                      hint={stage === "live" ? "Skips review. New versions still go to review." : "The partner (or you, for a direct client) approves them next."}
                    >
                      <Select id="imp-stage" name="stage" value={stage} onChange={(e) => setStage(e.target.value as "review" | "live")}>
                        <option value="review">Finished, need review</option>
                        <option value="live">Already live in Ads Manager</option>
                      </Select>
                    </Field>
                  </div>
                    </div>
                  </details>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
      <div className="dw-foot">
        {state?.error && <span className="err mr-auto">{state.error}</span>}
        {!state?.error && parts.length > 0 && describeCount > 0 && <span className="dim mr-auto text-[13px]">Details added to {describeCount} existing.</span>}
        <Button onClick={onCancel}>Cancel</Button>
        <SubmitButton pendingText="Adding…" disabled={!source || looking || (ticked.length === 0 && describeCount === 0 && refileCount === 0)}>
          {submitLabel}
        </SubmitButton>
      </div>
    </form>
  );
}

/** Editors first, then admins (the creative director edits too). */
function editorsOf(team: Member[]) {
  return team.filter((m) => can.produce(m)).sort((a, b) => Number(b.role === "editor") - Number(a.role === "editor"));
}

/** Copies the prompt that makes Claude write creatives.json with the ads. */
function PromptHelp({ naming, services }: { naming: { angle: string[]; hook: string[] }; services: string[] }) {
  const toast = useToast();
  return (
    <div className="box mt-3 flex items-start gap-3 text-[13px]">
      <Sparkles size={14} className="mt-0.5 shrink-0 text-blue-text" />
      <span className="min-w-0 flex-1">
        Give Claude this prompt in the chat where you make the ads. It writes <span className="mono">{DETAILS_FILE}</span>: put it in the folder or paste it
        above, and every ad becomes searchable by what&apos;s in it.
      </span>
      <Button
        sm
        onClick={async () => {
          await copyText(claudePrompt({ angles: naming.angle, hooks: naming.hook, services }));
          toast("Prompt copied. Paste it into Claude.");
        }}
      >
        Copy prompt
      </Button>
    </div>
  );
}

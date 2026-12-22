"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { Play, Sparkles, Star } from "lucide-react";
import type { Member, Project } from "@/db/schema";
import type { CreativeRow } from "@/lib/queries";
import { planVariation, setWinner } from "@/app/actions";
import { copyText } from "@/lib/copy";
import { variationPrompt } from "@/lib/details";
import { driveThumbnailUrl } from "@/lib/drive";
import { can } from "@/lib/format";
import { ActionButton, SubmitButton, useToast } from "./client";
import { ImportDriveButton } from "./import-drive";
import { Button, Field, Input, Select, StatusBadge, Tag, Textarea, cx } from "./ui";

type Naming = { format: string[]; angle: string[]; hook: string[] };
type Campaign = Pick<Project, "id" | "name">;
type Mode = "prompt" | "plan" | null;

/**
 * The original and everything made from it, however long ago. Three ways to add to it:
 * drop in finished videos, brief an editor, or get the prompt to make them with Claude.
 */
export function Variations({ c, family, naming, team, campaigns }: { c: CreativeRow; family: CreativeRow[]; naming: Naming; team: Member[]; campaigns: Campaign[] }) {
  const [mode, setMode] = useState<Mode>(null);
  const original = family.find((f) => !f.parentId) ?? c;
  const count = family.length - 1;
  const toggle = (m: Mode) => setMode((x) => (x === m ? null : m));
  return (
    <section className="panel mt-3" id="variations">
      <div className="panel-head flex-wrap gap-y-2 !py-2.5">
        <h2>Variations</h2>
        <span className="sub">{count === 0 ? "None yet" : `${count} of ${original.code}`}</span>
        <div className="spacer" />
        <Button sm onClick={() => toggle("prompt")} aria-expanded={mode === "prompt"}>
          <Sparkles size={13} /> Claude prompt
        </Button>
        <Button sm onClick={() => toggle("plan")} aria-expanded={mode === "plan"}>
          Brief an editor
        </Button>
        <ImportDriveButton
          sm
          primary
          label="Add finished videos"
          opts={{ clientId: c.clientId, projectId: original.projectId ?? undefined, variationOf: { id: original.id, code: original.code, title: original.title } }}
        />
      </div>
      <div className="panel-body">
        {mode === "prompt" && <PromptBuilder original={original} family={family} naming={naming} />}
        {mode === "plan" && <PlanForm original={original} naming={naming} team={team} campaigns={campaigns} onCancel={() => setMode(null)} />}
        {count === 0 ? (
          <p className="dim text-[12.5px]">
            Is this one doing well? Make variations of it: same ad, one thing changed. They all stay together here, so in a few months you can see
            what was tried and add more.
          </p>
        ) : (
          <div className="family">
            {family.map((f) => (
              <Link key={f.id} href={`/creatives/${f.id}`} className={cx("fam", f.id === c.id && "cur")} aria-current={f.id === c.id || undefined}>
                <span className="fam-thumb">
                  {f.latestFileId && !f.latestFileId.startsWith("DEMO") ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={driveThumbnailUrl(f.latestFileId, 200)} alt="" loading="lazy" referrerPolicy="no-referrer" />
                  ) : (
                    <Play size={13} className="text-text-4" />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <Tag>{f.code}</Tag>
                    {f.winner && <Star size={12} fill="currentColor" className="shrink-0 text-amber" aria-label="Winner" />}
                  </span>
                  <span className="fam-note">{f.parentId ? f.variantNote || f.title : "Original"}</span>
                  <StatusBadge status={f.status} />
                </span>
              </Link>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

function PromptBuilder({ original, family, naming }: { original: CreativeRow; family: CreativeRow[]; naming: Naming }) {
  const toast = useToast();
  const [count, setCount] = useState("5");
  const [test, setTest] = useState("");
  const thin = !original.summary && !original.script && !original.onScreenText;
  async function copy() {
    await copyText(
      variationPrompt({
        ad: { ...original, client: original.client.businessName || original.client.name },
        tried: family.filter((f) => f.parentId).map((f) => ({ code: f.code, change: f.variantNote, hook: f.hook, winner: f.winner })),
        count: Math.min(30, Math.max(1, Math.round(Number(count)) || 1)),
        test: test.trim(),
        angles: naming.angle,
        hooks: naming.hook,
        services: original.client.services,
      }),
    );
    toast("Prompt copied. Paste it into Claude.");
  }
  return (
    <div className="box fields mb-4">
      <div className="hint !mt-0">
        The prompt carries the original&apos;s hook, script and why it works, plus every variation already tried, so Claude doesn&apos;t repeat them.
      </div>
      {thin && (
        <div className="text-[12px] text-amber">
          We don&apos;t have this ad&apos;s script or description yet, so Claude will ask for it. Fill in &ldquo;What&apos;s in this ad&rdquo; below for a
          better prompt.
        </div>
      )}
      <div className="flex flex-wrap items-end gap-3">
        <Field label="How many" htmlFor="vp-count">
          <Input id="vp-count" type="number" min={1} max={30} value={count} onChange={(e) => setCount(e.target.value)} className="!w-20" />
        </Field>
        <Field label="What to test (optional)" htmlFor="vp-test" className="min-w-[200px] flex-1">
          <Input id="vp-test" value={test} onChange={(e) => setTest(e.target.value)} placeholder="New hooks only · 15-second cuts · summer offer" />
        </Field>
        <Button variant="primary" onClick={copy}>
          Copy prompt
        </Button>
      </div>
    </div>
  );
}

function PlanForm({ original, naming, team, campaigns, onCancel }: { original: CreativeRow; naming: Naming; team: Member[]; campaigns: Campaign[]; onCancel: () => void }) {
  const [state, action] = useActionState(planVariation.bind(null, original.id), undefined);
  const editors = team.filter((m) => can.edit(m.role)).sort((a, b) => Number(b.role === "editor") - Number(a.role === "editor"));
  const options = (list: string[], current: string) => [...new Set([current, ...list].filter(Boolean))];
  return (
    <form action={action} className="box fields mb-4">
      <div className="hint !mt-0">It lands in To do on the board, linked to the original so the editor can watch it first.</div>
      <Field label="What should be different?" htmlFor="v-note">
        <Input id="v-note" name="variantNote" placeholder="New hook: start on the finished house" autoFocus required />
      </Field>
      <Field label="Instructions for the editor" htmlFor="v-brief">
        <Textarea id="v-brief" name="brief" rows={5} defaultValue={original.brief} />
      </Field>
      <div className="cols">
        <Field label="Editor" htmlFor="v-editor">
          <Select id="v-editor" name="assigneeId" defaultValue={original.assigneeId ?? editors[0]?.id ?? ""}>
            <option value="">Unassigned</option>
            {editors.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Due date" htmlFor="v-due">
          <Input id="v-due" name="dueDate" type="date" />
        </Field>
      </div>
      <div className="cols-3">
        <Field label="Campaign" htmlFor="v-campaign">
          <Select id="v-campaign" name="projectId" defaultValue={original.projectId ?? ""}>
            <option value="">No campaign</option>
            {campaigns.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Hook" htmlFor="v-hook">
          <Select id="v-hook" name="hook" defaultValue={original.hook}>
            {!original.hook && <option value="">None</option>}
            {options(naming.hook, original.hook).map((h) => (
              <option key={h}>{h}</option>
            ))}
          </Select>
        </Field>
        <Field label="Format" htmlFor="v-format">
          <Select id="v-format" name="format" defaultValue={original.format}>
            {options(naming.format, original.format).map((f) => (
              <option key={f}>{f}</option>
            ))}
          </Select>
        </Field>
      </div>
      {state?.error && <div className="err">{state.error}</div>}
      <div className="flex gap-2">
        <SubmitButton sm pendingText="Creating…">
          Create variation
        </SubmitButton>
        <Button sm variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** Star for the best ads, with the reason: it's what the variations prompt builds on. */
export function WinnerBar({ c }: { c: Pick<CreativeRow, "id" | "winner" | "winnerNote"> }) {
  const [note, setNote] = useState(c.winnerNote);
  if (!c.winner) {
    return (
      <ActionButton action={() => setWinner(c.id, true)} success="Marked as a winner. Say why it works, up here." title="One of your best ads: find it under All ads, Winners">
        <Star size={13} /> Winner
      </ActionButton>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Star size={14} fill="currentColor" className="shrink-0 text-amber" />
      <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Why does it work? e.g. $11 leads" aria-label="Why it works" className="!w-56" />
      {note.trim() !== c.winnerNote && (
        <ActionButton sm variant="primary" action={() => setWinner(c.id, true, note)} success="Saved">
          Save
        </ActionButton>
      )}
      <ActionButton sm variant="ghost" action={() => setWinner(c.id, false)} success="Star removed">
        Remove star
      </ActionButton>
    </span>
  );
}

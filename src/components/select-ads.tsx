"use client";

import { createContext, useContext, useEffect, useState, useTransition, type ReactNode } from "react";
import { Check, CheckSquare, MessageSquare, Trash2, X } from "lucide-react";
import type { Status } from "@/db/schema";
import { bulkAds, bulkClientVideos, type BulkAction, type BulkResult } from "@/app/bulk-actions";
import { STATUSES, statusLabel } from "@/lib/format";
import { Modal, useToast } from "./client";
import { Button, Textarea, cx } from "./ui";

/** An ad that can be selected. For a client, the version they're looking at comes along. */
export type PickAd = { id: number; status: Status; versionId?: number };
/** What the person may do. `client`: a direct client looking at their videos. */
export type SelectRules = { client?: boolean; approve?: boolean; statuses?: Status[]; remove?: boolean };

type Ctx = { on: boolean; setOn: (on: boolean) => void; picked: Map<number, PickAd>; toggle: (ads: PickAd[]) => void };
const SelectCtx = createContext<Ctx | null>(null);

/** Put around a page's ads: tick several, then act on them together from the bar at the bottom. */
export function SelectAds({ rules, children }: { rules: SelectRules; children: ReactNode }) {
  const [on, setMode] = useState(false);
  const [picked, setPicked] = useState<Map<number, PickAd>>(new Map());
  const setOn = (to: boolean) => {
    setMode(to);
    if (!to) setPicked(new Map());
  };
  const toggle = (ads: PickAd[]) => {
    setPicked((now) => {
      const next = new Map(now);
      if (ads.every((a) => next.has(a.id))) ads.forEach((a) => next.delete(a.id));
      else ads.forEach((a) => next.set(a.id, a));
      return next;
    });
    setMode(true);
  };
  return (
    <SelectCtx.Provider value={{ on, setOn, picked, toggle }}>
      {children}
      {on && <SelectBar rules={rules} picked={picked} setPicked={setPicked} close={() => setOn(false)} />}
    </SelectCtx.Provider>
  );
}

/** Starts selecting. */
export function SelectButton({ className }: { className?: string }) {
  const ctx = useContext(SelectCtx);
  if (!ctx) return null;
  return (
    <button type="button" className={cx("btn sm", className)} aria-pressed={ctx.on} onClick={() => ctx.setOn(!ctx.on)}>
      <CheckSquare size={14} /> {ctx.on ? "Done" : "Select"}
    </button>
  );
}

/**
 * The tick on a card or a folder. While selecting, the whole card is the button; before that it's a small box
 * that shows when you point at the card.
 */
export function Pick({ ads, name }: { ads: PickAd[]; name: string }) {
  const ctx = useContext(SelectCtx);
  if (!ctx || ads.length === 0) return null;
  const n = ads.filter((a) => ctx.picked.has(a.id)).length;
  const all = n === ads.length;
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={all ? true : n > 0 ? "mixed" : false}
      aria-label={`Select ${name}`}
      className={cx("pick", ctx.on && "full", n > 0 && "on")}
      data-pick={JSON.stringify(ads)}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        ctx.toggle(ads);
      }}
    >
      <span>{all ? <Check size={14} strokeWidth={3} /> : n > 0 ? <i /> : null}</span>
    </button>
  );
}

function SelectBar({ rules, picked, setPicked, close }: { rules: SelectRules; picked: Map<number, PickAd>; setPicked: (m: Map<number, PickAd>) => void; close: () => void }) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [ask, setAsk] = useState<"approve" | "changes" | "delete" | null>(null);
  const [note, setNote] = useState("");
  const what = rules.client ? "video" : "ad";
  const count = (n: number) => `${n} ${what}${n === 1 ? "" : "s"}`;
  const ads = [...picked.values()];
  const inReview = ads.filter((a) => a.status === (rules.client ? "client_review" : "review"));
  const live = ads.filter((a) => a.status === "live").length;
  const others = ads.length - inReview.length;
  const leftOut = others > 0 ? ` The other ${others} ${others === 1 ? "isn't" : "aren't"} waiting for ${rules.client ? "you" : "review"} and will stay as ${others === 1 ? "it is" : "they are"}.` : "";
  // Statuses with their own button, or that happen by themselves, aren't in the menu.
  const statuses = STATUSES.filter((s) => rules.statuses?.includes(s.key) && !(rules.approve && (s.key === "approved" || s.key === "revisions")));

  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && !ask && !pending && close();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  /** Everything that's on screen: not what's inside a closed campaign. */
  const visible = () => {
    const all = new Map<number, PickAd>();
    document.querySelectorAll<HTMLElement>("[data-pick]").forEach((el) => {
      if (el.offsetParent) for (const a of JSON.parse(el.dataset.pick!) as PickAd[]) all.set(a.id, a);
    });
    return all;
  };

  const run = (list: PickAd[], action: BulkAction, did: string) =>
    start(async () => {
      let res: BulkResult;
      try {
        res =
          rules.client && (action.do === "approve" || action.do === "changes")
            ? await bulkClientVideos(list.map((a) => ({ id: a.id, versionId: a.versionId ?? 0 })), action)
            : await bulkAds(list.map((a) => a.id), action);
      } catch {
        return toast("That didn't go through. Check your connection and try again.", "err");
      }
      setAsk(null);
      if (res.error) return toast(res.error, "err");
      const skipped = res.skipped.reduce((sum, s) => sum + s.n, 0);
      const why = skipped ? ` ${skipped} skipped: ${res.skipped[0].why}` : "";
      toast(res.done ? `${did} ${count(res.done)}.${why}` : `Nothing changed.${why}`, res.done ? undefined : "err");
      if (res.done) {
        setNote("");
        close();
      }
    });

  return (
    <>
      <div className="selbar" role="toolbar" aria-label="Selected">
        <button type="button" className="sel-x" onClick={close} aria-label="Stop selecting" title="Stop selecting">
          <X size={17} />
        </button>
        <b aria-live="polite">{ads.length ? `${count(ads.length)} selected` : `Select ${what}s`}</b>
        <button
          type="button"
          className="sel-all"
          title="Everything on this page. Closed campaigns aren't included."
          onClick={() => setPicked(new Map([...picked, ...visible()]))}
        >
          Select all
        </button>
        <span className="sel-acts">
          {(rules.client || rules.approve) && (
            <>
              <button type="button" className="sel-main" disabled={pending || inReview.length === 0} onClick={() => setAsk("approve")}>
                <Check size={15} /> Approve{inReview.length > 0 && inReview.length < ads.length ? ` ${inReview.length}` : ""}
              </button>
              <button type="button" disabled={pending || inReview.length === 0} onClick={() => setAsk("changes")}>
                <MessageSquare size={15} /> Ask for changes
              </button>
            </>
          )}
          {statuses.length > 0 && (
            <label className={cx("sel-move", (pending || ads.length === 0) && "off")}>
              Move to…
              <select
                value=""
                disabled={pending || ads.length === 0}
                aria-label="Move the selected ads to a stage"
                onChange={(e) => {
                  const status = e.target.value as Status;
                  if (status) run(ads, { do: "status", status }, `Moved to ${statusLabel(status)}:`);
                }}
              >
                <option value="">Move to…</option>
                {statuses.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          {rules.remove && (
            <button type="button" className="sel-del" disabled={pending || ads.length === 0} onClick={() => setAsk("delete")}>
              <Trash2 size={15} /> Delete
            </button>
          )}
        </span>
      </div>
      <Modal open={ask !== null} onClose={() => !pending && setAsk(null)}>
        <div className="modal-body">
          {ask === "delete" ? (
            <>
              <h3>Delete {count(ads.length)}?</h3>
              <p>
                {ads.length === 1 ? "Its" : "Their"} versions and notes go too, and this can&apos;t be undone. The videos stay in Google Drive.
                {live > 0 && <b className="mt-2 block text-red">{live === ads.length ? (live === 1 ? "It's live right now." : "They're all live right now.") : `${live} of them ${live === 1 ? "is" : "are"} live right now.`}</b>}
              </p>
            </>
          ) : ask === "approve" ? (
            <>
              <h3>Approve {count(inReview.length)}?</h3>
              <p>
                {rules.client ? "We'll launch them next." : "They move on to the next step. A direct client with a login gets to see them."}
                {leftOut}
              </p>
            </>
          ) : (
            <>
              <h3>Ask for changes on {count(inReview.length)}</h3>
              <p>The same note goes on each one.{leftOut}</p>
              <Textarea rows={4} value={note} autoFocus onChange={(e) => setNote(e.target.value)} placeholder="What should change?" aria-label="What should change?" maxLength={5000} className="mb-4" />
            </>
          )}
          <div className="flex justify-end gap-2">
            <Button disabled={pending} onClick={() => setAsk(null)}>
              Cancel
            </Button>
            {ask === "delete" ? (
              <Button variant="danger" disabled={pending} onClick={() => run(ads, { do: "delete" }, "Deleted")}>
                {pending ? "Deleting…" : `Delete ${count(ads.length)}`}
              </Button>
            ) : ask === "approve" ? (
              <Button variant="primary" disabled={pending} onClick={() => run(inReview, { do: "approve" }, "Approved")}>
                {pending ? "Approving…" : `Approve ${count(inReview.length)}`}
              </Button>
            ) : (
              <Button variant="primary" disabled={pending || !note.trim()} onClick={() => run(inReview, { do: "changes", note }, "Asked for changes on")}>
                {pending ? "Sending…" : "Send"}
              </Button>
            )}
          </div>
        </div>
      </Modal>
    </>
  );
}

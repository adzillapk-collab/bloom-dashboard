"use client";

import { useState, useTransition } from "react";
import { Check } from "lucide-react";
import type { ActionState } from "@/app/actions";
import type { ClientAdState } from "@/lib/client-area";
import { useToast } from "@/components/client";
import { Ago, Button, Textarea, cx } from "@/components/ui";
import { clientApprove, clientNote } from "../../actions";

type Note = { id: number; body: string; resolved: boolean; createdAt: Date };

const SAYS: Record<ClientAdState, { title: string; text: string }> = {
  waiting: { title: "Happy with this video?", text: "Approve it and we'll launch it. If something should change, write it below." },
  changes: { title: "We're working on it", text: "The new version will show up here when it's ready for you." },
  approved: { title: "Approved", text: "Thank you! We'll launch it next. Need something changed after all? Message us." },
  live: { title: "This one is live", text: "It's running right now." },
};

export function ClientDecision({ adId, versionId, state, notes, preview }: { adId: number; versionId: number; state: ClientAdState; notes: Note[]; preview: boolean }) {
  const toast = useToast();
  const [text, setText] = useState("");
  const [pending, start] = useTransition();
  const run = (action: () => Promise<ActionState>, done: string, after?: () => void) =>
    start(async () => {
      const res = await action();
      if (res?.error) return toast(res.error, "err");
      toast(done);
      after?.();
    });
  const canWrite = state === "waiting" || state === "changes";

  return (
    <>
      <section className="panel decide">
        <h2 className="cl-ask">{SAYS[state].title}</h2>
        <div className="next">{SAYS[state].text}</div>
        {state === "waiting" && (
          <div className="acts">
            <Button variant="primary" disabled={pending || preview} onClick={() => run(() => clientApprove(adId, versionId), "Approved. Thank you!")}>
              <Check size={16} /> Approve
            </Button>
          </div>
        )}
      </section>
      {(canWrite || notes.length > 0) && (
        <section className="panel notes">
          <div className="panel-head">
            <h2>Your changes</h2>
          </div>
          <div className="notes-body">
            {notes.length > 0 && (
              <div className="notes-list">
                {notes.map((n) => (
                  <div key={n.id} className={cx("cmt", n.resolved && "resolved")}>
                    <div className="cmt-head">
                      <b>{n.resolved ? "Done" : "You asked"}</b>
                      <span className="when">
                        <Ago date={n.createdAt} />
                      </span>
                    </div>
                    <div className="cmt-body">{n.body}</div>
                  </div>
                ))}
              </div>
            )}
            {canWrite && (
              <form
                className={cx("composer", notes.length === 0 && "border-t-0")}
                onSubmit={(e) => {
                  e.preventDefault();
                  if (text.trim()) run(() => clientNote(adId, versionId, text), "Sent. We'll get to work on it.", () => setText(""));
                }}
              >
                <div className="composer-box">
                  <Textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder={state === "waiting" ? "What should we change?" : "Anything else to change?"} aria-label="What should we change?" maxLength={5000} disabled={preview} />
                  <div className="composer-foot">
                    <div className="spacer" />
                    <Button type="submit" sm disabled={pending || preview || !text.trim()}>
                      {pending ? "Sending…" : "Send changes"}
                    </Button>
                  </div>
                </div>
              </form>
            )}
          </div>
        </section>
      )}
    </>
  );
}

"use client";

import { useActionState, useState } from "react";
import type { Status } from "@/db/schema";
import { Trash2 } from "lucide-react";
import { approveCreative, deleteCreative, markLive, submitForReview } from "@/app/actions";
import { ActionButton, Modal, SubmitButton, useActionFeedback } from "./client";
import { Button, Field, Input } from "./ui";

/**
 * The one thing the current person can do next, shown in the top bar.
 * Sending a video back isn't a button: the reviewer's first note on it does that.
 */
export function CreativeActions(props: {
  creativeId: number;
  status: Status;
  latestNumber: number;
  latestIsDraft: boolean;
  canEdit: boolean;
  canReview: boolean;
  canLaunch: boolean;
  canDelete: boolean;
}) {
  const { creativeId, status, latestNumber: n } = props;
  const [liveOpen, setLiveOpen] = useState(false);
  const editorStage = status === "brief" || status === "editing" || status === "revisions";

  return (
    <>
      {props.canDelete && (
        <ActionButton variant="ghost" confirm="Delete this ad and its notes?" title="Delete this ad" action={() => deleteCreative(creativeId)}>
          <Trash2 size={14} /> Delete
        </ActionButton>
      )}
      {editorStage && props.canEdit && props.latestIsDraft && (
        <ActionButton variant="primary" action={() => submitForReview(creativeId)} success={`V${n} sent for review`}>
          Submit V{n} for review
        </ActionButton>
      )}

      {status === "review" && props.canReview && (
        <ActionButton variant="primary" action={() => approveCreative(creativeId)} success="Approved. It's now in the launch queue.">
          Approve V{n}
        </ActionButton>
      )}

      {status === "approved" && props.canLaunch && (
        <Button variant="primary" onClick={() => setLiveOpen(true)}>
          Mark as live
        </Button>
      )}

      <Modal open={liveOpen} onClose={() => setLiveOpen(false)}>
        <MarkLiveForm creativeId={creativeId} onDone={() => setLiveOpen(false)} />
      </Modal>
    </>
  );
}

function MarkLiveForm({ creativeId, onDone }: { creativeId: number; onDone: () => void }) {
  const [state, action] = useActionState(markLive.bind(null, creativeId), undefined);
  const error = useActionFeedback(state, "Marked as live", onDone);
  return (
    <form action={action}>
      <div className="modal-body">
        <h3>Mark as live</h3>
        <p>Do this after the ad is published in Ads Manager with the name above.</p>
        <Field label="Campaign / ad set (optional)" htmlFor="ml-adset" hint="So everyone knows where it's running.">
          <Input id="ml-adset" name="adSetNote" autoFocus placeholder="Roofing · Austin 25mi · Broad" />
        </Field>
        {error && <div className="err mt-2">{error}</div>}
      </div>
      <div className="dw-foot">
        <Button onClick={onDone}>Cancel</Button>
        <SubmitButton pendingText="Saving…">Mark as live</SubmitButton>
      </div>
    </form>
  );
}

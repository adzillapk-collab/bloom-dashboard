"use client";

import { useActionState, useState } from "react";
import { markLive } from "@/app/actions";
import { Modal, SubmitButton, useActionFeedback } from "@/components/client";
import { Button, Field, Input } from "@/components/ui";

export function MarkLiveButton({ creativeId }: { creativeId: number }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button sm variant="primary" onClick={() => setOpen(true)}>
        Mark live
      </Button>
      <Modal open={open} onClose={() => setOpen(false)}>
        <Form creativeId={creativeId} onDone={() => setOpen(false)} />
      </Modal>
    </>
  );
}

function Form({ creativeId, onDone }: { creativeId: number; onDone: () => void }) {
  const [state, action] = useActionState(markLive.bind(null, creativeId), undefined);
  const error = useActionFeedback(state, "Marked as live", onDone);
  return (
    <form action={action} className="text-left whitespace-normal">
      <div className="modal-body">
        <h3>Mark as live</h3>
        <p>Once it&apos;s published in Ads Manager under its ad name.</p>
        <Field label="Where is it running? (optional)" htmlFor={`ml-${creativeId}`}>
          <Input id={`ml-${creativeId}`} name="adSetNote" autoFocus placeholder="Roofing · Austin 25mi · Broad" />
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

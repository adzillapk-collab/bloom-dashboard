"use client";

import { startTransition, useActionState } from "react";
import { updateCampaign } from "@/app/actions";
import { useActionFeedback } from "@/components/client";
import { Button, Field, Input, Textarea } from "@/components/ui";

type Values = { name: string; footageFolderUrl: string; driveFolderUrl: string; brief: string; dueDate: string };

export function CampaignForm({ id, values, onDone }: { id: number; values: Values; onDone: () => void }) {
  const [state, action, pending] = useActionState(updateCampaign.bind(null, id), undefined);
  const error = useActionFeedback(state, "Campaign saved", onDone);
  return (
    <form
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(e) => {
        // Submitted by hand so a failed save keeps what was typed.
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => action(fd));
      }}
    >
      <div className="dw-body">
        <div className="sec-body fields">
          <Field label="Name" htmlFor="er-name">
            <Input id="er-name" name="name" defaultValue={values.name} required />
          </Field>
          <Field label="What's needed" htmlFor="er-brief">
            <Textarea id="er-brief" name="brief" rows={6} defaultValue={values.brief} />
          </Field>
          <Field label="Finished ads folder" htmlFor="er-ads" hint="What Share copies, and where Update from Drive looks.">
            <Input id="er-ads" name="driveFolderUrl" defaultValue={values.driveFolderUrl} placeholder="https://drive.google.com/drive/folders/…" />
          </Field>
          <Field label="Footage folder" htmlFor="er-footage">
            <Input id="er-footage" name="footageFolderUrl" defaultValue={values.footageFolderUrl} placeholder="https://drive.google.com/drive/folders/…" />
          </Field>
          <Field label="Needed by" htmlFor="er-due">
            <Input id="er-due" name="dueDate" type="date" defaultValue={values.dueDate} className="!w-48" />
          </Field>
        </div>
      </div>
      <div className="dw-foot">
        {error && <span className="err mr-auto">{error}</span>}
        <Button onClick={onDone}>Cancel</Button>
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </Button>
      </div>
    </form>
  );
}

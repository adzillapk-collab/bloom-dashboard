"use client";

import { startTransition, useActionState } from "react";
import { updateCampaign } from "@/app/actions";
import { useActionFeedback } from "@/components/client";
import { Button, Field, Input, Textarea } from "@/components/ui";

type Values = { name: string; footageFolderUrl: string; driveFolderUrl: string; brief: string; dueDate: string };

export function CampaignForm({ id, values }: { id: number; values: Values }) {
  const [state, action, pending] = useActionState(updateCampaign.bind(null, id), undefined);
  const error = useActionFeedback(state, "Campaign saved");
  return (
    <form
      className="fields"
      onSubmit={(e) => {
        // Submitted by hand so a failed save keeps what was typed.
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => action(fd));
      }}
    >
      <Field label="Name" htmlFor="er-name">
        <Input id="er-name" name="name" defaultValue={values.name} required />
      </Field>
      <Field label="Footage folder" htmlFor="er-footage">
        <Input id="er-footage" name="footageFolderUrl" defaultValue={values.footageFolderUrl} placeholder="https://drive.google.com/drive/folders/…" />
      </Field>
      <Field label="Finished ads folder" htmlFor="er-ads" hint="The link behind “Copy campaign link”. “Update from Drive” reads it too.">
        <Input id="er-ads" name="driveFolderUrl" defaultValue={values.driveFolderUrl} placeholder="https://drive.google.com/drive/folders/…" />
      </Field>
      <Field label="What's needed" htmlFor="er-brief">
        <Textarea id="er-brief" name="brief" rows={5} defaultValue={values.brief} />
      </Field>
      <Field label="Needed by" htmlFor="er-due">
        <Input id="er-due" name="dueDate" type="date" defaultValue={values.dueDate} className="!w-48" />
      </Field>
      <div className="flex items-center gap-3">
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? "Saving…" : "Save campaign"}
        </Button>
        {error && <span className="err">{error}</span>}
      </div>
    </form>
  );
}

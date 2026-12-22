"use client";

import { useActionState } from "react";
import type { Person } from "@/db/schema";
import { createPartner, deletePartner, setMemberActive, updatePartner } from "@/app/actions";
import { ActionButton, SubmitButton, useActionFeedback } from "./client";
import { Field, Input } from "./ui";

const EMAIL_HINT = "The Google account they sign in with. More than one? Separate them with commas.";

export function NewPartnerForm() {
  const [state, action] = useActionState(createPartner, undefined);
  return (
    <form action={action} className="fields">
      <Field label="Name" htmlFor="partner-name">
        <Input id="partner-name" name="name" required placeholder="Sarah" autoFocus />
      </Field>
      <Field label="Google email" htmlFor="partner-email" hint={`${EMAIL_HINT} You can add it later.`}>
        <Input id="partner-email" name="email" type="email" multiple autoComplete="off" />
      </Field>
      {state?.error && <div className="err">{state.error}</div>}
      <div>
        <SubmitButton pendingText="Adding…">Add partner</SubmitButton>
      </div>
    </form>
  );
}

/** A partner's name and Google email, and switching them off or removing them. */
export function PartnerAccount({ partner: p }: { partner: Person }) {
  const [state, action] = useActionState(updatePartner.bind(null, p.id), undefined);
  const error = useActionFeedback(state, "Saved");
  return (
    <form key={`${p.name}|${p.email}`} action={action} className="fields">
      {!p.active && <div className="text-[12.5px] text-amber">Switched off: {p.name} can&apos;t sign in.</div>}
      <div className="cols">
        <Field label="Name" htmlFor="p-name">
          <Input id="p-name" name="name" defaultValue={p.name} required />
        </Field>
        <Field label="Google email" htmlFor="p-email" hint={EMAIL_HINT}>
          <Input id="p-email" name="email" type="email" multiple defaultValue={p.email} autoComplete="off" />
        </Field>
      </div>
      {error && <div className="err">{error}</div>}
      <div className="flex flex-wrap items-center gap-2">
        <SubmitButton>Save</SubmitButton>
        <div className="spacer" />
        <ActionButton variant="ghost" action={setMemberActive.bind(null, p.id, !p.active)} success={p.active ? `${p.name} can't sign in now` : `${p.name} can sign in again`}>
          {p.active ? "Switch off" : "Switch on"}
        </ActionButton>
        <ActionButton variant="ghost" confirm="Sure? Delete" title="Their clients become direct clients. Notes stay." action={deletePartner.bind(null, p.id)}>
          Delete
        </ActionButton>
      </div>
    </form>
  );
}

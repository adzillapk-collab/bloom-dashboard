"use client";

import { startTransition, useActionState, useState } from "react";
import Link from "next/link";
import type { Client, Member } from "@/db/schema";
import { saveClient } from "@/app/actions";
import { useActionFeedback } from "./client";
import { Button, Field, Input, Select, Textarea, cx } from "./ui";

/** Client settings, laid out like the DM Bot "Defaults" page: what it is on the left, fields on the right. */
export function ClientForm({ client, email, partners, partnerId }: { client?: Client; /** Their own sign-in, if they have one. */ email?: string; partners: Pick<Member, "id" | "name">[]; partnerId?: number }) {
  const [state, action, pending] = useActionState(saveClient, undefined);
  const [dirty, setDirty] = useState(false);
  const error = useActionFeedback(state, client ? "Client saved" : undefined, () => setDirty(false));
  const locked = !!client && client.nextNumber > 1;
  // New clients default to white label when there's a partner (that's most of the work).
  const [kind, setKind] = useState<"white_label" | "direct">(
    client ? (client.partnerId ? "white_label" : "direct") : partnerId || partners.length ? "white_label" : "direct",
  );

  return (
    <form
      className="settings"
      onInput={() => setDirty(true)}
      onSubmit={(e) => {
        // Submitted by hand so a failed save keeps what was typed (form actions reset the fields).
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => action(fd));
      }}
    >
      {client && <input type="hidden" name="id" value={client.id} />}
      <input type="hidden" name="kind" value={kind} />

      <div className="s-sec">
        <div>
          <h3>Type</h3>
          <p>White label: a partner brings us this client and reviews the ads. Direct: our own client.</p>
        </div>
        <div className="fields">
          <div className="seg w-fit">
            {(
              [
                ["white_label", "White label"],
                ["direct", "Direct"],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                className={cx(kind === k && "on")}
                aria-pressed={kind === k}
                onClick={() => {
                  setKind(k);
                  setDirty(true);
                }}
              >
                {label}
              </button>
            ))}
          </div>
          {kind === "white_label" &&
            (partners.length ? (
              <Field label="Partner" htmlFor="c-partner" hint="The client shows under this partner in the sidebar.">
                <Select id="c-partner" name="partnerId" defaultValue={client?.partnerId ?? partnerId ?? partners[0].id} className="!w-64">
                  {partners.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </Select>
              </Field>
            ) : (
              <div className="dim text-[13px]">
                No partners yet.{" "}
                <Link href="/partners/new" className="link">
                  Add a partner
                </Link>{" "}
                first.
              </div>
            ))}
        </div>
      </div>

      {kind === "direct" && (
        <div className="s-sec">
          <div>
            <h3>Client login</h3>
            <p>With an email here, the client signs in to watch and approve their own videos, after we approve them. Leave it empty to only send Drive links.</p>
          </div>
          <div className="fields">
            <Field label="Client's Google email" htmlFor="c-email" hint="More than one person? Separate the emails with commas. Removing one signs them out.">
              <Input id="c-email" name="email" type="email" multiple defaultValue={email} autoComplete="off" placeholder="john@example.com" />
            </Field>
          </div>
        </div>
      )}

      <div className="s-sec">
        <div>
          <h3>Client</h3>
          <p>The code starts every Creative ID, e.g. JOHN-0001. It locks once ads exist so live ad names never change.</p>
        </div>
        <div className="fields">
          <div className="cols">
            <Field label="Name" htmlFor="c-name">
              <Input id="c-name" name="name" defaultValue={client?.name} required placeholder="John" />
            </Field>
            <Field label="Code" htmlFor="c-code" hint={locked ? "Locked: ads already use it." : "Short, uppercase."}>
              <Input id="c-code" name="code" defaultValue={client?.code} required readOnly={locked} className="mono uppercase" placeholder="JOHN" maxLength={10} />
            </Field>
          </div>
          <div className="cols">
            <Field label="Business name" htmlFor="c-biz">
              <Input id="c-biz" name="businessName" defaultValue={client?.businessName} placeholder="Bright Home Roofing" />
            </Field>
            <Field label="Location" htmlFor="c-loc">
              <Input id="c-loc" name="location" defaultValue={client?.location} placeholder="Austin, TX" />
            </Field>
          </div>
          <div className="cols">
            <Field label="Services" htmlFor="c-services" hint="One per line. Shown when creating a brief.">
              <Textarea id="c-services" name="services" rows={3} defaultValue={client?.services.join("\n")} />
            </Field>
            <Field label="Videos per week" htmlFor="c-quota" hint="The weekly target.">
              <Input id="c-quota" name="weeklyQuota" type="number" min={0} defaultValue={client?.weeklyQuota ?? 10} />
            </Field>
          </div>
        </div>
      </div>

      <div className="s-sec">
        <div>
          <h3>Brand kit</h3>
          <p>Shown on every brief for this client so editors don&apos;t have to ask.</p>
        </div>
        <div className="fields">
          <div className="cols">
            <Field label="End card text" htmlFor="c-endcard">
              <Input id="c-endcard" name="endCardText" defaultValue={client?.endCardText} placeholder="Bright Home Roofing Austin" />
            </Field>
            <Field label="Call to action" htmlFor="c-cta">
              <Input id="c-cta" name="cta" defaultValue={client?.cta} placeholder="Get a free estimate today!" />
            </Field>
          </div>
          <div className="cols">
            <Field label="Logo files" htmlFor="c-logo">
              <Input id="c-logo" name="logoUrl" defaultValue={client?.logoUrl} placeholder="Drive link" />
            </Field>
            <Field label="Colours & fonts" htmlFor="c-colors">
              <Input id="c-colors" name="brandColors" defaultValue={client?.brandColors} placeholder="#1B3A5C, white · Montserrat" />
            </Field>
          </div>
        </div>
      </div>

      <div className="s-sec">
        <div>
          <h3>Google Drive</h3>
          <p>Editors pull footage from the first folder and upload finished exports to the second.</p>
        </div>
        <div className="fields">
          <Field label="Footage folder" htmlFor="c-assets">
            <Input id="c-assets" name="assetsFolderUrl" defaultValue={client?.assetsFolderUrl} placeholder="https://drive.google.com/drive/folders/…" />
          </Field>
          <Field label="Upload folder for finished ads" htmlFor="c-delivery" hint={`Share it as "Anyone with the link can view" so the review player can stream from it.`}>
            <Input id="c-delivery" name="deliveryFolderUrl" defaultValue={client?.deliveryFolderUrl} placeholder="https://drive.google.com/drive/folders/…" />
          </Field>
        </div>
      </div>

      <div className="s-sec">
        <div>
          <h3>Brief template</h3>
          <p>Copied into every new creative for this client. Edit it per creative if needed.</p>
        </div>
        <div className="fields">
          <Field label="Default brief" htmlFor="c-brief">
            <Textarea id="c-brief" name="defaultBrief" rows={7} defaultValue={client?.defaultBrief} />
          </Field>
        </div>
      </div>

      <div className="s-sec">
        <div>
          <h3>Notes</h3>
          <p>Do&apos;s and don&apos;ts, test ideas, anything the team should know.</p>
        </div>
        <div className="fields">
          <Textarea name="notes" rows={4} defaultValue={client?.notes} aria-label="Notes" />
        </div>
      </div>

      <div className="savebar">
        <span className={cx("msg", (dirty || error) && "dirty")}>{error ?? (dirty ? "Unsaved changes" : client ? "All changes saved" : "")}</span>
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? "Saving…" : client ? "Save changes" : "Add client"}
        </Button>
      </div>
    </form>
  );
}

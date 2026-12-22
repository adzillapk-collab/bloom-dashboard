"use client";

import { createContext, useActionState, useCallback, useContext, useState, type ReactNode } from "react";
import { Plus } from "lucide-react";
import type { Client } from "@/db/schema";
import { createCampaign } from "@/app/actions";
import { Drawer, SubmitButton } from "./client";
import { Button, Field, Input, Select, Textarea, type ButtonVariant } from "./ui";

const Ctx = createContext<(clientId?: number) => void>(() => {});
export const useNewCampaign = () => useContext(Ctx);

/** A campaign for one of the partner's clients: what's needed and where the footage is. */
export function NewCampaignProvider({ clients, children }: { clients: Client[]; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [clientId, setClientId] = useState<number | undefined>();
  const [session, setSession] = useState(0);
  const openDrawer = useCallback((id?: number) => {
    setClientId(id);
    setSession((s) => s + 1);
    setOpen(true);
  }, []);
  return (
    <Ctx.Provider value={openDrawer}>
      {children}
      <Drawer open={open} onClose={() => setOpen(false)} title="New campaign" sub="Which client it's for, what's needed, and where the footage is.">
        {session > 0 && <CampaignForm key={session} clients={clients} initialClientId={clientId} onCancel={() => setOpen(false)} />}
      </Drawer>
    </Ctx.Provider>
  );
}

export function NewCampaignButton({
  clientId,
  variant = "default",
  block,
  label = "New campaign",
  sm,
}: {
  clientId?: number;
  variant?: ButtonVariant;
  block?: boolean;
  label?: string;
  sm?: boolean;
}) {
  const open = useNewCampaign();
  return (
    <Button variant={variant} block={block} sm={sm} onClick={() => open(clientId)}>
      <Plus size={14} strokeWidth={2.2} />
      <span className="lab">{label}</span>
    </Button>
  );
}

function CampaignForm({ clients, initialClientId, onCancel }: { clients: Client[]; initialClientId?: number; onCancel: () => void }) {
  const [state, action] = useActionState(createCampaign, undefined);
  if (clients.length === 0) {
    return <div className="panel-body dim">Add a client first, under Clients.</div>;
  }
  return (
    <form action={action} className="flex min-h-0 flex-1 flex-col">
      <div className="dw-body">
        <div className="sec">
          <div className="sec-body pt-4">
            <div className="fields">
              <Field label="Client" htmlFor="cp-client">
                <Select id="cp-client" name="clientId" defaultValue={initialClientId ?? clients[0]?.id ?? ""}>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.businessName && c.businessName !== c.name ? `${c.name} · ${c.businessName}` : c.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Campaign name" htmlFor="cp-name" hint="Leave empty to use the footage folder's name.">
                <Input id="cp-name" name="name" autoFocus placeholder="October roofing ads" />
              </Field>
              <Field label="Footage folder" htmlFor="cp-footage" hint={`Google Drive folder with the client's raw videos and photos, shared as "Anyone with the link".`}>
                <Input id="cp-footage" name="footageFolderUrl" placeholder="https://drive.google.com/drive/folders/…" />
              </Field>
              <Field label="What's needed" htmlFor="cp-brief" hint="How many ads, which services, the offer, anything to avoid.">
                <Textarea id="cp-brief" name="brief" rows={6} placeholder={"5 before/after ads for roof replacement.\nCTA: free estimate. Don't show house numbers."} />
              </Field>
              <Field label="Needed by" htmlFor="cp-due">
                <Input id="cp-due" name="dueDate" type="date" className="!w-48" />
              </Field>
            </div>
          </div>
        </div>
      </div>
      <div className="dw-foot">
        {state?.error && <span className="err mr-auto">{state.error}</span>}
        <Button onClick={onCancel}>Cancel</Button>
        <SubmitButton pendingText="Creating…">Create campaign</SubmitButton>
      </div>
    </form>
  );
}

"use client";

import { can } from "@/lib/format";
import { createContext, useActionState, useCallback, useContext, useState, type ReactNode } from "react";
import { ChevronRight, Plus } from "lucide-react";
import type { Client, Member, Project } from "@/db/schema";
import { createCreative } from "@/app/actions";
import { adName } from "@/lib/naming";
import { Drawer, SubmitButton } from "./client";
import { Button, Field, Input, Select, Tag, Textarea, cx } from "./ui";

type Naming = { format: string[]; angle: string[]; hook: string[] };
/** What the drawers know about a client and a campaign. */
export type FormClient = Pick<Client, "id" | "name" | "businessName" | "code" | "nextNumber" | "services" | "defaultBrief" | "assetsFolderUrl">;
export type FormCampaign = Pick<Project, "id" | "name" | "clientId">;
type Data = { clients: FormClient[]; team: Member[]; projects: FormCampaign[]; naming: Naming };

const Ctx = createContext<(clientId?: number, projectId?: number) => void>(() => {});
export const useNewCreative = () => useContext(Ctx);

export function NewCreativeProvider({ data, children }: { data: Data; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [clientId, setClientId] = useState<number | undefined>();
  const [session, setSession] = useState(0);
  const [projectId, setProjectId] = useState<number | undefined>();
  const openDrawer = useCallback((id?: number, campaignId?: number) => {
    setClientId(id);
    setProjectId(campaignId);
    setSession((s) => s + 1); // fresh form every time it opens
    setOpen(true);
  }, []);
  return (
    <Ctx.Provider value={openDrawer}>
      {children}
      <Drawer open={open} onClose={() => setOpen(false)} title="Plan an ad" sub="For an ad that isn't made yet.">
        {session > 0 && <NewCreativeForm key={session} data={data} initialClientId={clientId} initialProjectId={projectId} onCancel={() => setOpen(false)} />}
      </Drawer>
    </Ctx.Provider>
  );
}

export function NewCreativeButton({
  clientId,
  projectId,
  label = "Plan an ad",
  block,
  className,
  variant = "primary",
}: {
  clientId?: number;
  projectId?: number;
  label?: string;
  block?: boolean;
  className?: string;
  variant?: "primary" | "default";
}) {
  const open = useNewCreative();
  return (
    <Button variant={variant} block={block} className={className} onClick={() => open(clientId, projectId)}>
      <Plus size={14} strokeWidth={2.2} />
      <span className="lab">{label}</span>
    </Button>
  );
}

function NewCreativeForm({
  data,
  initialClientId,
  initialProjectId,
  onCancel,
}: {
  data: Data;
  initialClientId?: number;
  initialProjectId?: number;
  onCancel: () => void;
}) {
  const { clients, team, naming } = data;
  const [state, action] = useActionState(createCreative, undefined);
  const [clientId, setClientId] = useState<number | undefined>(initialClientId ?? clients[0]?.id);
  const client = clients.find((c) => c.id === clientId);
  const [brief, setBrief] = useState(client?.defaultBrief ?? "");
  const [format, setFormat] = useState(naming.format[0] ?? "");
  const [angle, setAngle] = useState("");
  const [hook, setHook] = useState("");
  // Editors first, then admins (the creative director edits too).
  const editors = team.filter((m) => can.edit(m.role)).sort((a, b) => Number(b.role === "editor") - Number(a.role === "editor"));
  const others = team.filter((m) => !can.edit(m.role));

  if (clients.length === 0) {
    return <div className="panel-body dim">Add a client first, from the Clients page.</div>;
  }

  return (
    <form action={action} className="flex min-h-0 flex-1 flex-col">
      <div className="dw-body">
        <div className="sec">
          <div className="sec-body pt-4">
            <div className="fields">
              <div className="cols">
                <Field label="Client" htmlFor="nc-client">
                  <Select
                    id="nc-client"
                    name="clientId"
                    value={clientId ?? ""}
                    onChange={(e) => {
                      const next = clients.find((c) => c.id === Number(e.target.value));
                      // Swap the brief for the new client's default unless someone already edited it.
                      if (!brief.trim() || brief === client?.defaultBrief) setBrief(next?.defaultBrief ?? "");
                      setClientId(next?.id);
                    }}
                  >
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              <Field label="Campaign" htmlFor="nc-project">
                <Select id="nc-project" name="projectId" key={`p-${clientId}`} defaultValue={clientId === initialClientId ? (initialProjectId ?? "") : ""}>
                  <option value="">No campaign</option>
                  {data.projects
                    .filter((p) => p.clientId === clientId)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                </Select>
              </Field>
              </div>
              <Field label="Title" htmlFor="nc-title" >
                <Input id="nc-title" name="title" required autoFocus placeholder="Full roof replacement" />
              </Field>
            </div>
          </div>
        </div>

        <div className="sec">
          <div className="sec-body pt-4">
            <div className="fields">
              <Field label="Brief" htmlFor="nc-brief">
                <Textarea id="nc-brief" name="brief" rows={6} value={brief} onChange={(e) => setBrief(e.target.value)} />
              </Field>
              <div className="cols">
                <Field label="Editor" htmlFor="nc-editor">
                  <Select id="nc-editor" name="assigneeId" defaultValue={editors[0]?.id ?? ""}>
                    <option value="">Unassigned</option>
                    {editors.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                    {others.length > 0 && (
                      <optgroup label="Others">
                        {others.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </Select>
                </Field>
                <Field label="Due date" htmlFor="nc-due">
                  <Input id="nc-due" name="dueDate" type="date" />
                </Field>
              </div>
            </div>
          </div>
        </div>
        <div className="sec">
          <div className="sec-body pt-4">
            <details className="more">
              <summary>
                <ChevronRight size={15} /> More: footage, service, ad name
              </summary>
              <div className="fields mt-3">
              <Field label="Footage to use" htmlFor="nc-footage" hint="Drive folder links, or which property / before-after set.">
                <Textarea id="nc-footage" name="sourceFootage" rows={2} placeholder={client?.assetsFolderUrl || "https://drive.google.com/drive/folders/…"} />
              </Field>
                <Field label="Service" htmlFor="nc-service">
                  <Select id="nc-service" name="service" key={clientId} defaultValue="">
                    <option value="">Any</option>
                    {(client?.services ?? []).map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </Select>
                </Field>
            <div>
            <div className="lbl">Ad name</div>
            <div className="cols-3">
              <Select name="format" value={format} onChange={(e) => setFormat(e.target.value)} aria-label="Format">
                {naming.format.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </Select>
              <Select name="angle" value={angle} onChange={(e) => setAngle(e.target.value)} aria-label="Angle">
                <option value="">Angle…</option>
                {naming.angle.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </Select>
              <Select name="hook" value={hook} onChange={(e) => setHook(e.target.value)} aria-label="Hook">
                <option value="">Hook…</option>
                {naming.hook.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </Select>
            </div>
            <div className="mt-2.5">
              <Tag className={cx("!max-w-full", (!angle || !hook) && "opacity-70")}>
                {client ? adName({ clientCode: client.code, number: client.nextNumber, format, angle: angle || "Angle", hook: hook || "Hook", version: 1 }) : "Pick a client"}
              </Tag>
            </div>
            </div>
              </div>
            </details>
          </div>
        </div>
      </div>
      <div className="dw-foot">
        {state?.error && <span className="err mr-auto">{state.error}</span>}
        <Button onClick={onCancel}>Cancel</Button>
        <SubmitButton pendingText="Creating…">Create ad</SubmitButton>
      </div>
    </form>
  );
}

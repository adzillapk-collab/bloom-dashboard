"use client";

import { useActionState, useRef, useState, useTransition } from "react";
import { Ellipsis, Trash2, UserX, X } from "lucide-react";
import { addMember, addNamingOption, deleteMember, deleteNamingOption, setMemberActive, updateMember, type ActionState } from "@/app/actions";
import type { Person, NamingKind } from "@/db/schema";
import { ACCESS, ROLES, can, isTeamRole, roleLabel } from "@/lib/format";
import { toToken } from "@/lib/naming";
import { Menu, MenuAction, useActionFeedback, useToast } from "@/components/client";
import { Avatar, Button, Input, Select, cx } from "@/components/ui";

/** Only an admin edits people; everyone else sees who's on the team. */
export function MemberRow({ member: m, canManage, isMe }: { member: Person; canManage: boolean; isMe: boolean }) {
  const toast = useToast();
  const [dirty, setDirty] = useState(false);
  const [pending, start] = useTransition();
  if (!canManage) {
    return (
      <div className={cx("list-row", !m.active && "opacity-50")}>
        <Avatar member={m} size={26} />
        <b className="font-medium">{m.name}</b>
        <span className="dim">
          {roleLabel(m.role)}
          {can.manage(m) && " · Admin"}
        </span>
      </div>
    );
  }
  return (
    <form
      className={cx("list-row", !m.active && "opacity-50")}
      onChange={() => setDirty(true)}
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        start(async () => {
          const res = await updateMember(m.id, fd);
          if (res?.error) return toast(res.error, "err");
          setDirty(false);
          toast(`${fd.get("name")} updated`);
        });
      }}
    >
      <Avatar member={m} size={26} />
      <Input name="name" defaultValue={m.name} aria-label="Name" className="!w-36" />
      <Input name="email" type="email" multiple defaultValue={m.email} placeholder="Google email, needed to sign in" title="More than one? Separate them with commas." aria-label={`${m.name}'s Google email`} autoComplete="off" className="!w-auto min-w-[220px] flex-1" />
      <div className="flex flex-wrap items-center gap-2">
        <Select name="role" defaultValue={m.role} aria-label="Role" className="!w-44">
          {ROLES.filter((r) => isTeamRole(r.key)).map((r) => (
            <option key={r.key} value={r.key}>
              {r.label}
            </option>
          ))}
        </Select>
        <Select name="access" defaultValue={m.isAdmin ? "admin" : "standard"} aria-label="Access" className="!w-32">
          {ACCESS.map((a) => (
            <option key={a.key} value={a.key}>
              {a.label}
            </option>
          ))}
        </Select>
        <input type="color" name="color" defaultValue={m.color} aria-label="Colour" className="h-9 w-10 cursor-pointer rounded-[10px] border border-line-2 bg-field p-0.5" />
        {dirty && (
          <Button type="submit" sm variant="primary" disabled={pending}>
            {pending ? "Saving…" : "Save"}
          </Button>
        )}
        {isMe ? (
          <span className="w-9" />
        ) : (
          <Menu trigger={<Ellipsis size={18} />} label={`More for ${m.name}`} className="btn icon ghost">
            <MenuAction
              icon={<UserX size={17} />}
              hint={m.active ? "They can't sign in, everything stays" : undefined}
              action={setMemberActive.bind(null, m.id, !m.active)}
              success={m.active ? `${m.name} deactivated` : `${m.name} reactivated`}
            >
              {m.active ? "Deactivate" : "Reactivate"}
            </MenuAction>
            <MenuAction danger icon={<Trash2 size={17} />} confirm={`Delete ${m.name}?`} hint="Their ads and notes stay, without their name" success={`${m.name} deleted`} action={deleteMember.bind(null, m.id)}>
              Delete
            </MenuAction>
          </Menu>
        )}
      </div>
    </form>
  );
}

export function AddMemberForm() {
  const ref = useRef<HTMLFormElement>(null);
  const [state, action] = useActionState(addMember, undefined);
  const error = useActionFeedback(state, "Person added. They sign in with that Google account.", () => ref.current?.reset());
  return (
    <form ref={ref} action={action} className="flex flex-wrap items-center gap-2">
      <Input name="name" placeholder="Add a person…" className="!w-40" aria-label="Name" required />
      <Input name="email" type="email" multiple placeholder="Their Google email" aria-label="Their Google email" autoComplete="off" className="!w-auto min-w-[200px] flex-1" />
      <div className="flex flex-wrap items-center gap-2">
        <Select name="role" defaultValue="editor" className="!w-44" aria-label="Role">
          {ROLES.filter((r) => isTeamRole(r.key)).map((r) => (
            <option key={r.key} value={r.key}>
              {r.label}
            </option>
          ))}
        </Select>
        <Select name="access" defaultValue={"standard"} aria-label="Access" className="!w-32">
          {ACCESS.map((a) => (
            <option key={a.key} value={a.key}>
              {a.label}
            </option>
          ))}
        </Select>
        <input type="color" name="color" defaultValue="#0ea5e9" aria-label="Colour" className="h-9 w-10 cursor-pointer rounded-[10px] border border-line-2 bg-field p-0.5" />
        <Button type="submit">Add</Button>
      </div>
      {error && <span className="err">{error}</span>}
    </form>
  );
}

export function NamingGroup({ kind, title, rows }: { kind: NamingKind; title: string; rows: { id: number; value: string }[] }) {
  const ref = useRef<HTMLFormElement>(null);
  const [pending, start] = useTransition();
  const [state, action] = useActionState((prev: ActionState, fd: FormData) => addNamingOption(kind, prev, fd), undefined);
  const error = useActionFeedback(state, undefined, () => ref.current?.reset());
  return (
    <div>
      <div className="lbl">{title}</div>
      <div className="chips">
        {rows.map((r) => (
          <span key={r.id} className="chip" title={`In the ad name: ${toToken(r.value)}`}>
            {r.value}
            <button type="button" disabled={pending} onClick={() => start(() => deleteNamingOption(r.id))} aria-label={`Remove ${r.value}`} title="Remove">
              <X size={12} />
            </button>
          </span>
        ))}
        <form ref={ref} action={action} className="inline-flex">
          <Input name="value" placeholder={`Add ${title.toLowerCase().slice(0, -1)}…`} className="!h-[32px] !w-36 !rounded-full text-[13px]" aria-label={`New ${kind}`} />
        </form>
      </div>
      {error && <div className="err mt-1.5">{error}</div>}
    </div>
  );
}

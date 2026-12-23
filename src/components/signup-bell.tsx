"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Bell, ChevronRight } from "lucide-react";
import type { SignupRequest } from "@/db/schema";
import { approveSignup, countSignups, rejectSignup, restoreSignup } from "@/app/actions";
import { ActionButton, Drawer, useToast } from "./client";
import { ACCESS, ROLES, TEAM_ROLES } from "@/lib/format";
import { Ago, Avatar, Button, EmptyState, Select, cx } from "./ui";

/** The admin's bell: people who signed up and are waiting to be let in. */
export function SignupBell({ requests, clients }: { requests: SignupRequest[]; clients: { id: number; name: string }[] }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const pathname = usePathname();
  const waiting = requests.filter((r) => !r.rejectedAt);
  const rejected = requests.filter((r) => r.rejectedAt);

  // Looks for new ones when you open a page or come back to the tab, at most once a minute. Not on a timer:
  // a tab left open would keep the database awake all day.
  const checked = useRef(0);
  const shown = useRef(waiting.length);
  useEffect(() => {
    shown.current = waiting.length;
  }, [waiting.length]);
  useEffect(() => {
    if (!checked.current) checked.current = Date.now();
    const check = async () => {
      if (document.visibilityState !== "visible" || Date.now() - checked.current < 60_000) return;
      checked.current = Date.now();
      const n = await countSignups().catch(() => shown.current);
      if (n !== shown.current) router.refresh();
    };
    check();
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
  }, [pathname, router]);

  const label = waiting.length ? `${waiting.length} waiting for approval` : "Notifications";
  return (
    <>
      <button type="button" className={cx("nav bell", open && "on")} onClick={() => setOpen(true)} title={label} aria-label={label}>
        <Bell size={18} strokeWidth={1.8} />
        {waiting.length > 0 && <span className="count mine">{waiting.length}</span>}
      </button>
      <Drawer open={open} onClose={() => setOpen(false)} title="Notifications" sub="People asking for access to Bloom">
        <div className="dw-body px-5 pb-6">
          {waiting.length === 0 && <EmptyState title="Nobody is waiting">When someone signs up, you approve or reject them here.</EmptyState>}
          {waiting.map((r) => (
            <Request key={r.id} request={r} clients={clients} />
          ))}
          {rejected.length > 0 && (
            <details className="more mt-5">
              <summary>
                <ChevronRight size={15} /> Rejected ({rejected.length})
              </summary>
              {rejected.map((r) => (
                <div key={r.id} className="list-row">
                  <div className="min-w-0 flex-1">
                    <div className="truncate">{r.name}</div>
                    <div className="dim truncate text-[13px]">{r.email}</div>
                  </div>
                  <ActionButton sm variant="ghost" action={restoreSignup.bind(null, r.id)} success={`${r.name} is waiting again`}>
                    Undo
                  </ActionButton>
                </div>
              ))}
            </details>
          )}
        </div>
      </Drawer>
    </>
  );
}

function Request({ request: r, clients }: { request: SignupRequest; clients: { id: number; name: string }[] }) {
  const toast = useToast();
  const [who, setWho] = useState("");
  const [access, setAccess] = useState("standard");
  const onTeam = TEAM_ROLES.some((r) => r === who);
  const [pending, start] = useTransition();
  return (
    <section className="signup" aria-label={r.name}>
      <div className="flex items-center gap-3">
        <Avatar member={{ name: r.name, color: "#64748b" }} size={34} />
        <div className="min-w-0 flex-1">
          <b className="block truncate font-medium">{r.name}</b>
          <span className="dim block truncate text-[13px]" title={r.email}>
            {r.email}
          </span>
        </div>
        <span className="dim text-[12.5px]">
          <Ago date={r.createdAt} />
        </span>
      </div>
      {/* No default: a client must never get the team's access by accident. */}
      <Select value={who} onChange={(e) => setWho(e.target.value)} aria-label={`Who ${r.name} is`}>
        <option value="">Who are they?</option>
        <optgroup label="Our team, sees everything">
          {ROLES.filter((x) => TEAM_ROLES.includes(x.key)).map((x) => (
            <option key={x.key} value={x.key}>
              {x.label}
            </option>
          ))}
        </optgroup>
        <optgroup label="Sees only their own clients">
          <option value="reviewer">Partner</option>
        </optgroup>
        {clients.length > 0 && (
          <optgroup label="Client, sees only their own videos">
            {clients.map((c) => (
              <option key={c.id} value={`client:${c.id}`}>
                {c.name}
              </option>
            ))}
          </optgroup>
        )}
      </Select>
      {onTeam && (
        <Select value={access} onChange={(e) => setAccess(e.target.value)} aria-label={`${r.name}'s access`}>
          {ACCESS.map((a) => (
            <option key={a.key} value={a.key}>
              {a.label} access
            </option>
          ))}
        </Select>
      )}
      <div className="flex gap-2">
        <Button
          variant="primary"
          disabled={!who || pending}
          onClick={() =>
            start(async () => {
              const res = await approveSignup(r.id, who, onTeam && access === "admin");
              if (res?.error) toast(res.error, "err");
              else toast(`${r.name} can sign in now`);
            })
          }
        >
          {pending ? "Approving…" : "Approve"}
        </Button>
        <ActionButton variant="ghost" confirm="Sure? Reject" action={rejectSignup.bind(null, r.id)} success={`${r.name} rejected`}>
          Reject
        </ActionButton>
      </div>
    </section>
  );
}

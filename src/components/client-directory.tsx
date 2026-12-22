"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import type { ClientSummary } from "@/lib/client-summary";
import { ClientCard } from "./client-card";
import { ButtonLink, EmptyState, Input, cx } from "./ui";

export type DirectoryGroup = { partner: { id: number; name: string; active: boolean } | null; clients: ClientSummary[] };

const FILTERS: { key: string; label: string; has: (c: ClientSummary) => boolean }[] = [
  { key: "all", label: "All", has: () => true },
  { key: "review", label: "To review", has: (c) => c.review > 0 },
  { key: "changes", label: "Changes", has: (c) => c.changes > 0 },
  { key: "ready", label: "To launch", has: (c) => c.ready > 0 },
];

/** Every client, always A to Z. Typing narrows it; Enter opens the first one left. */
export function ClientDirectory({ groups, covers }: { groups: DirectoryGroup[]; covers: Map<number, string[]> }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [key, setKey] = useState("all");
  const filter = FILTERS.find((f) => f.key === key)!;
  const all = groups.flatMap((g) => g.clients);
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (c: ClientSummary) => filter.has(c) && terms.every((t) => `${c.name} ${c.businessName}`.toLowerCase().includes(t));
  const narrowed = terms.length > 0 || key !== "all";
  const shown = groups.map((g) => ({ ...g, clients: g.clients.filter(matches) })).filter((g) => g.clients.length || (g.partner && !narrowed));
  const first = shown.find((g) => g.clients.length)?.clients[0];
  const headed = groups.some((g) => g.partner);

  return (
    <>
      <div className="toolbar">
        <div className="search-big">
          <Search size={16} className="search-ic" />
          <Input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && q.trim() && first && router.push(`/clients/${first.id}`)}
            placeholder="Find a client"
            aria-label="Find a client"
          />
        </div>
        <div className="seg">
          {FILTERS.filter((f) => f.key === "all" || f.key === key || all.some(f.has)).map((f) => (
            <button key={f.key} type="button" className={cx(f.key === key && "on")} aria-pressed={f.key === key} onClick={() => setKey(f.key)}>
              {f.label} <span className="n">{all.filter(f.has).length}</span>
            </button>
          ))}
        </div>
      </div>
      {shown.length === 0 && <EmptyState title={q.trim() ? `No client matches "${q.trim()}".` : "Nothing here right now"} />}
      {shown.map((g) => (
        <section key={g.partner?.id ?? "direct"} className="mb-9">
          {headed && (
            <div className="section-title !mt-0">
              <h2>{g.partner ? `${g.partner.name}'s clients` : "Direct clients"}</h2>
              <span>{g.partner && !g.partner.active ? "switched off" : g.clients.length}</span>
              <div className="spacer" />
              {g.partner && (
                <ButtonLink href={`/partners/${g.partner.id}`} sm variant="ghost">
                  Manage {g.partner.name}
                </ButtonLink>
              )}
            </div>
          )}
          {g.clients.length === 0 ? (
            <div className="list">
              <div className="li dim">
                <span className="li-main">No clients yet.</span>
                <ButtonLink href={`/clients/new?partner=${g.partner?.id}`} sm>
                  Add one
                </ButtonLink>
              </div>
            </div>
          ) : (
            <div className="clients">
              {g.clients.map((c) => (
                <ClientCard key={c.id} c={c} covers={covers.get(c.id)} />
              ))}
            </div>
          )}
        </section>
      ))}
    </>
  );
}

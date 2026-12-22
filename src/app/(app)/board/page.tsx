import type { Metadata } from "next";
import Link from "next/link";
import { requireTeam } from "@/lib/access";
import { getClients, listCreatives } from "@/lib/queries";
import type { Status } from "@/db/schema";
import { Select, TopBar, cx } from "@/components/ui";
import { AutoSubmit } from "@/components/auto-submit";
import { KCard } from "@/components/kcard";
import { LibraryViews } from "@/components/library-views";

export const metadata: Metadata = { title: "Board" };

/** All ads by stage. The same ads as the grid, for seeing where work is stuck. */
export default async function BoardPage({ searchParams }: { searchParams: Promise<{ client?: string; mine?: string }> }) {
  const me = await requireTeam();
  const sp = await searchParams;
  const clientId = Number(sp.client) || undefined;
  const mine = sp.mine === "1";
  const [clientList, rows] = await Promise.all([getClients(), listCreatives({ clientId, assigneeId: mine ? me.id : undefined })]);
  const by = (...s: Status[]) => rows.filter((r) => s.includes(r.status));
  const columns = [
    { key: "todo", label: "To do", dot: "grey", items: by("brief") },
    // Sent-back work first: it's the most urgent.
    { key: "editing", label: "Editing", dot: "blue", items: [...by("revisions"), ...by("editing")] },
    { key: "review", label: "In review", dot: "amber", items: by("review") },
    { key: "ready", label: "Ready to launch", dot: "green", items: by("approved") },
    { key: "live", label: "Live", dot: "violet", items: by("live").sort((a, b) => +(b.launchedAt ?? 0) - +(a.launchedAt ?? 0)).slice(0, 20) },
  ];
  const href = (m: boolean) => `/board?${new URLSearchParams({ ...(sp.client ? { client: sp.client } : {}), ...(m ? { mine: "1" } : {}) })}`;

  return (
    <>
      <TopBar title="All ads">
        <LibraryViews view="board" clientId={clientId} />
      </TopBar>
      <div className="content wide">
        <div className="toolbar">
          <div className="seg">
            <Link href={href(false)} className={cx(!mine && "on")}>
              Everyone
            </Link>
            <Link href={href(true)} className={cx(mine && "on")}>
              Mine
            </Link>
          </div>
          {clientList.length > 1 && (
            <form>
              <AutoSubmit />
              {mine && <input type="hidden" name="mine" value="1" />}
              <Select name="client" defaultValue={sp.client ?? ""} aria-label="Client" className="!w-44">
                <option value="">All clients</option>
                {clientList.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </form>
          )}
        </div>
        <div className="board" style={{ ["--cols" as string]: columns.length }}>
          {columns.map((col) => (
            <section key={col.key} className="lane">
              <div className="col-head">
                <i className={`dot-${col.dot}`} />
                {col.label}
                <span className="n">{col.items.length}</span>
              </div>
              <div className="col-body">
                {col.items.map((c) => (
                  <KCard key={c.id} c={c} showClient={!clientId} />
                ))}
                {col.items.length === 0 && <div className="col-empty">Empty</div>}
              </div>
            </section>
          ))}
        </div>
      </div>
    </>
  );
}

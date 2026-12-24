import type { Metadata } from "next";
import Link from "next/link";
import { Search as SearchIcon } from "lucide-react";
import { foldStacks, getClients, getStacks, searchCreatives } from "@/lib/queries";
import { requireMember } from "@/lib/session";
import { visibleClientIds } from "@/lib/access";
import { isTeamRole, selectRules, statusesFor } from "@/lib/format";
import { EmptyState, Input, Select, TopBar, cx } from "@/components/ui";
import { AutoSubmit } from "@/components/auto-submit";
import { LibraryViews } from "@/components/library-views";
import { AdCard } from "@/components/ad-card";
import { SelectAds, SelectButton } from "@/components/select-ads";

type Search = { q?: string; client?: string; show?: string; imported?: string; variations?: string; updated?: string; described?: string };
type Params = { searchParams: Promise<Search> };

export const dynamic = "force-dynamic";

const LIMIT = 120;

export async function generateMetadata({ searchParams }: Params): Promise<Metadata> {
  const q = (await searchParams).q?.trim();
  return { title: q ? `${q} · All ads` : "All ads" };
}

/** Every ad ever made, newest first. Search it, or narrow it to a client or the winners. Variations sit under their original. */
export default async function AllAdsPage({ searchParams }: Params) {
  const me = await requireMember();
  const team = isTeamRole(me.role);
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().slice(0, 200);
  const clientId = Number(sp.client) || undefined;
  const show = sp.show === "winners" && team ? sp.show : undefined;
  const ids = await visibleClientIds(me);
  const [hits, allClients] = await Promise.all([searchCreatives({ query: q, limit: LIMIT, clientIds: ids, clientId, show }), getClients()]);
  const clientList = ids ? allClients.filter((c) => ids.includes(c.id)) : allClients;
  const allowed = statusesFor(me);
  const stacks = foldStacks(hits, await getStacks(hits), !!q);

  const href = (next: "winners" | undefined) => {
    const p = new URLSearchParams();
    Object.entries({ q, client: sp.client, show: next }).forEach(([k, v]) => v && p.set(k, v));
    return `/search${p.size ? `?${p}` : ""}`;
  };
  const added = [
    [sp.imported, "ad"],
    [sp.variations, "variation"],
    [sp.updated, "new version"],
  ]
    .filter(([n]) => Number(n) > 0)
    .map(([n, label]) => `${Number(n)} ${label}${Number(n) === 1 ? "" : "s"}`);
  const described = Number(sp.described) || 0;

  return (
    <>
      <TopBar title="All ads">{team && <LibraryViews view="grid" clientId={clientId} />}</TopBar>
      <div className="content wide">
        <div className="toolbar">
          <form action="/search" className="flex min-w-[min(100%,300px)] flex-1 flex-wrap gap-2">
            <AutoSubmit />
            {show && <input type="hidden" name="show" value={show} />}
            <div className="search-big">
              <SearchIcon size={16} className="search-ic" />
              <Input name="q" type="search" defaultValue={q} key={q} placeholder="Search by name, hook, or what's in the video" aria-label="Search ads" />
            </div>
            {clientList.length > 1 && (
              <Select name="client" defaultValue={sp.client ?? ""} aria-label="Client" className="!w-40">
                <option value="">All clients</option>
                {clientList.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            )}
          </form>
          {team && <div className="seg">
            <Link href={href(undefined)} className={cx(!show && "on")}>
              All
            </Link>
            <Link href={href("winners")} className={cx(show === "winners" && "on")}>
              Winners
            </Link>
          </div>}
        </div>
        {(added.length > 0 || described > 0) && (
          <div className="flash">
            {added.length > 0 && `Added ${added.join(", ")}. `}
            {described > 0 && `Filled in what's in ${described} existing ad${described === 1 ? "" : "s"}.`}
          </div>
        )}
        {hits.length === 0 ? (
          show === "winners" && !q ? (
            <EmptyState title="No winners yet">Open a live ad that does well and star it. It collects here, ready for variations.</EmptyState>
          ) : (
            <EmptyState title={q ? `No ads match "${q}".` : "No ads yet"}>
              {q ? "Try fewer words, or the client's name." : null}
            </EmptyState>
          )
        ) : (
          <SelectAds key={`${q}|${clientId}|${show}`} rules={selectRules(me)}>
          <div className="mb-3 flex justify-end">
            <SelectButton />
          </div>
          <div className="posts">
            {stacks.map(({ lead: c, stack }) => (
              <AdCard
                key={c.id}
                ad={{
                  id: c.id,
                  title: c.title,
                  status: c.status,
                  versionCount: c.versionCount,
                  latestFileId: c.latestFileId,
                  openComments: c.openComments,
                  winner: team && c.winner,
                  meta: `${c.client.name} · ${c.code}`,
                  stack,
                  why: c.snippet ? `${c.snippet.field}: ${c.snippet.text}` : undefined,
                }}
                allowed={allowed}
              />
            ))}
          </div>
          </SelectAds>
        )}
      </div>
    </>
  );
}

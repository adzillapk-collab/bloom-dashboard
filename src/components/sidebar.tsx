"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Columns3, Eye, MessageSquare, Plus, Rocket, Search, Settings, Users } from "lucide-react";
import type { TreeGroup } from "@/lib/queries";
import { cx } from "./ui";

const ICONS = { Columns3, Eye, MessageSquare, Rocket, Search, Settings, Users };

export type NavItem = {
  href: string;
  label: string;
  icon: keyof typeof ICONS;
  count?: number;
  mine?: boolean;
  match?: string[];
  /** Only shown when the sidebar is the narrow icon rail (the client tree is hidden there). */
  railOnly?: boolean;
};

export function SideNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  return (
    <>
      {items.map((item) => {
        const Icon = ICONS[item.icon];
        const prefixes = item.match ?? [item.href];
        const active = prefixes.some((p) => (p === "/" ? pathname === "/" : pathname === p || pathname.startsWith(p + "/")));
        return (
          <Link key={item.href} href={item.href} className={cx("nav", active && "on", item.railOnly && "rail-only")} title={item.label}>
            <Icon size={16} strokeWidth={1.7} />
            <span className="lab">{item.label}</span>
            {!!item.count && <span className={cx("count", item.mine && "mine")}>{item.count}</span>}
          </Link>
        );
      })}
    </>
  );
}

/** Clients, grouped under each white-label partner, then our direct clients. */
export function ClientTree({ groups, isTeam }: { groups: TreeGroup[]; isTeam: boolean }) {
  const clients = groups.flatMap((g) => g.clients);
  // One group of direct clients needs no heading.
  const headed = groups.some((g) => g.partner);
  const pathname = usePathname();
  const campaignId = Number(pathname.match(/^\/campaigns\/(\d+)/)?.[1]) || null;
  const activeClient =
    Number(pathname.match(/^\/clients\/(\d+)/)?.[1]) || clients.find((c) => c.campaigns.some((p) => p.id === campaignId))?.id || null;

  return (
    <div className="tree">
      <div className="tree-label">
        {isTeam ? (
          <Link href="/clients" className="hover:text-text">
            Clients
          </Link>
        ) : (
          <span>{clients.length === 1 ? "Your ads" : "Your clients"}</span>
        )}
        {isTeam && (
          <Link href="/clients/new" className="tree-label-add" title="Add a client" aria-label="Add a client">
            <Plus size={13} />
          </Link>
        )}
      </div>
      {isTeam && clients.length === 0 && (
        <Link href="/clients/new" className="tree-client dim">
          <span className="tree-name">Add your first client</span>
        </Link>
      )}
      {groups.map((g) => (
        <div key={g.partner?.id ?? "direct"} className={cx(headed && "tree-group")}>
          {headed && (
            <div className="tree-group-head" title={g.partner ? `White label: ${g.partner.name}'s clients` : "Our own clients"}>
              {g.partner && isTeam ? (
                <Link href={`/partners/${g.partner.id}`} className="truncate hover:text-text">
                  {g.partner.name}
                </Link>
              ) : (
                <span className="truncate">{g.partner ? g.partner.name : "Direct"}</span>
              )}
              {g.partner && <span className="tree-group-kind">white label</span>}
            </div>
          )}
          {g.clients.map((c) => {
            const fresh = c.campaigns.filter((p) => p.isNew).length;
            return (
              <Link key={c.id} href={`/clients/${c.id}`} className={cx("tree-client", headed && "nested", c.id === activeClient && "on")} title={c.businessName || c.name}>
                <span className="tree-name">{c.name}</span>
                {c.inReview > 0 && (
                  <span className="tree-badge review" title={`${c.inReview} ad${c.inReview === 1 ? "" : "s"} waiting for review`}>
                    {c.inReview}
                  </span>
                )}
                {isTeam && fresh > 0 && (
                  <span className="tree-badge new" title={`${fresh} new campaign${fresh === 1 ? "" : "s"} with no ads yet`}>
                    New
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      ))}
    </div>
  );
}

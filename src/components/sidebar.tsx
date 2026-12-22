"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Eye, House, LayoutGrid, LogOut, PenLine, Plus, Rocket, Settings, Sparkles, Users, Video, FolderPlus } from "lucide-react";
import type { Member } from "@/db/schema";
import type { TreeGroup } from "@/lib/queries";
import { logout } from "@/app/actions";
import { claudePrompt } from "@/lib/details";
import { roleLabel } from "@/lib/format";
import { Menu, MenuAction, MenuButton, MenuCopy, MenuLine, MenuLink } from "./client";
import { useImportDrive } from "./import-drive";
import { useNewCampaign } from "./new-campaign";
import { useNewCreative } from "./new-creative";
import { Avatar, ClientMark, cx } from "./ui";

const ICONS = { Eye, House, LayoutGrid, Rocket, Users };

export type NavItem = {
  href: string;
  label: string;
  icon: keyof typeof ICONS;
  count?: number;
  /** The count is waiting on the person looking, so it's blue. */
  mine?: boolean;
  match?: string[];
  /** Only shown when the sidebar is narrow (the client list is hidden there). */
  railOnly?: boolean;
};

export function SideNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  return (
    <>
      {items.map((item) => {
        const Icon = ICONS[item.icon];
        const active = (item.match ?? [item.href]).some((p) => (p === "/" ? pathname === "/" : pathname === p || pathname.startsWith(p + "/")));
        return (
          <Link key={item.href} href={item.href} className={cx("nav", active && "on", item.railOnly && "rail-only")} title={item.label} aria-current={active ? "page" : undefined}>
            <Icon size={18} strokeWidth={1.8} />
            <span className="lab">{item.label}</span>
            {!!item.count && <span className={cx("count", item.mine && "mine")}>{item.count}</span>}
          </Link>
        );
      })}
    </>
  );
}

/** Everything you can start, behind one button. */
export function NewMenu({ naming }: { naming: { angle: string[]; hook: string[] } }) {
  const addVideos = useImportDrive();
  const newCampaign = useNewCampaign();
  const planAd = useNewCreative();
  return (
    <div className="side-new">
      <Menu
        block
        side="left"
        label="New"
        className="btn primary block"
        trigger={
          <>
            <Plus size={17} strokeWidth={2.2} />
            <span className="lab">New</span>
          </>
        }
      >
        <MenuButton icon={<Video size={17} />} hint="Finished ads, from a Google Drive link" onClick={() => addVideos()}>
          Add videos
        </MenuButton>
        <MenuButton icon={<FolderPlus size={17} />} hint="A set of ads for one client" onClick={() => newCampaign()}>
          New campaign
        </MenuButton>
        <MenuButton icon={<PenLine size={17} />} hint="Not made yet: brief an editor" onClick={() => planAd()}>
          Plan an ad
        </MenuButton>
        <MenuLine />
        <MenuCopy
          icon={<Sparkles size={17} />}
          hint="Paste it where you make ads with Claude"
          text={claudePrompt({ angles: naming.angle, hooks: naming.hook })}
          done="Prompt copied. Paste it into Claude."
        >
          Copy Claude prompt
        </MenuCopy>
      </Menu>
    </div>
  );
}

/** Clients, grouped under each partner, then our direct clients. */
export function ClientTree({ groups, isTeam }: { groups: TreeGroup[]; isTeam: boolean }) {
  const pathname = usePathname();
  const clients = groups.flatMap((g) => g.clients);
  // Only our direct clients: one plain heading is enough.
  const headed = groups.some((g) => g.partner) && isTeam;
  const campaignId = Number(pathname.match(/^\/campaigns\/(\d+)/)?.[1]) || null;
  const activeClient = Number(pathname.match(/^\/clients\/(\d+)/)?.[1]) || clients.find((c) => c.campaigns.some((p) => p.id === campaignId))?.id || null;

  return (
    <div className="tree">
      <div className="tree-label">
        {isTeam ? <Link href="/clients">Clients</Link> : <span>Clients</span>}
        {isTeam && (
          <Link href="/clients/new" className="tree-add" title="Add a client" aria-label="Add a client">
            <Plus size={15} />
          </Link>
        )}
      </div>
      {groups.map((g) => (
        <div key={g.partner?.id ?? "direct"} className="tree-group">
          {headed && (
            <div className="tree-label">
              {g.partner ? (
                <Link href={`/partners/${g.partner.id}`} className="truncate" title={`${g.partner.name} brings us these clients`}>
                  via {g.partner.name}
                </Link>
              ) : (
                <span>Direct</span>
              )}
            </div>
          )}
          {g.clients.map((c) => (
            <Link key={c.id} href={`/clients/${c.id}`} className={cx("nav tree-client", c.id === activeClient && "on")} title={c.businessName || c.name}>
              <ClientMark client={c} size={20} />
              <span className="truncate">{c.name}</span>
              {c.inReview > 0 && (
                <span className="n" title={`${c.inReview} waiting for review`}>
                  {c.inReview}
                </span>
              )}
            </Link>
          ))}
        </div>
      ))}
    </div>
  );
}

export function UserMenu({ me, isTeam }: { me: Member; isTeam: boolean }) {
  return (
    <div className="side-foot">
      <Menu
        block
        up
        side="left"
        label={me.name}
        className="me"
        trigger={
          <>
            <Avatar member={me} size={30} />
            <span className="who min-w-0">
              <b>{me.name}</b>
              <span className="role">{roleLabel(me.role)}</span>
            </span>
          </>
        }
      >
        {isTeam && (
          <>
            <MenuLink icon={<Settings size={17} />} hint="Team and ad naming" href="/settings">
              Settings
            </MenuLink>
            <MenuLink icon={<Users size={17} />} href="/clients">
              Partners &amp; clients
            </MenuLink>
            <MenuLine />
          </>
        )}
        <MenuAction icon={<LogOut size={17} />} action={logout}>
          Sign out
        </MenuAction>
      </Menu>
    </div>
  );
}

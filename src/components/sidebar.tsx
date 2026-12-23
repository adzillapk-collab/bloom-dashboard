"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Archive, Eye, FolderOpen, FolderPlus, House, LayoutGrid, LogOut, PenLine, Pin, PinOff, Plus, Settings, Sparkles, Users, Video } from "lucide-react";
import type { Member } from "@/db/schema";
import type { TreeClient, TreeGroup } from "@/lib/queries";
import { logout, setClientArchived } from "@/app/actions";
import { claudePrompt } from "@/lib/details";
import { can, roleLabel } from "@/lib/format";
import { useActiveClient } from "./active-client";
import { HoverLink } from "./hover-link";
import { ContextMenu, Menu, MenuAction, MenuButton, MenuCopy, MenuLine, MenuLink } from "./client";
import { useImportDrive } from "./import-drive";
import { useNewCampaign } from "./new-campaign";
import { useNewCreative } from "./new-creative";
import { Avatar, ClientMark, cx } from "./ui";

const ICONS = { Eye, House, LayoutGrid, Users };

export type NavItem = {
  href: string;
  label: string;
  icon: keyof typeof ICONS;
  count?: number;
  /** The count is waiting on the person looking, so it's blue. */
  mine?: boolean;
  match?: string[];
  /** Only this exact page counts, not the ones below it. */
  only?: string;
  /** Only shown when the sidebar is narrow (the client list is hidden there). */
  railOnly?: boolean;
};

export function SideNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  return (
    <>
      {items.map((item) => {
        const Icon = ICONS[item.icon];
        const active = item.only ? pathname === item.only : (item.match ?? [item.href]).some((p) => (p === "/" ? pathname === "/" : pathname === p || pathname.startsWith(p + "/")));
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

/**
 * Clients, grouped under each partner, then our direct clients. Always A to Z, so everyone's client stays
 * where they remember it. The ones you work on most can be pinned on top (kept in this browser).
 */
export function ClientTree({ groups, isTeam, pins: savedPins }: { groups: TreeGroup[]; isTeam: boolean; pins: number[] }) {
  const pathname = usePathname();
  const [menu, setMenu] = useState<{ client: TreeClient; at: { x: number; y: number } } | null>(null);
  const [pins, setPins] = useState(savedPins);
  const closeMenu = useCallback(() => setMenu(null), []);
  const box = useRef<HTMLDivElement>(null);
  const clients = groups.flatMap((g) => g.clients);
  const pinned = clients.filter((c) => pins.includes(c.id)).sort((a, b) => a.name.localeCompare(b.name));
  // Only our direct clients: one plain heading is enough.
  const headed = groups.some((g) => g.partner) && isTeam;
  const campaignId = Number(pathname.match(/^\/campaigns\/(\d+)/)?.[1]) || null;
  const fromPage = useActiveClient();
  const activeClient = Number(pathname.match(/^\/clients\/(\d+)/)?.[1]) || clients.find((c) => campaignId !== null && c.campaigns.includes(campaignId))?.id || fromPage;

  // Far down a long list, bring the client you're in into view.
  useEffect(() => {
    box.current?.querySelector(".tree-client.on")?.scrollIntoView({ block: "nearest" });
  }, [activeClient]);

  function togglePin(id: number) {
    const next = pins.includes(id) ? pins.filter((p) => p !== id) : [...pins, id];
    setPins(next);
    document.cookie = `pins=${next.join(".")}; path=/; max-age=31536000; samesite=lax`;
  }

  const row = (c: TreeClient) => {
    const isPinned = pins.includes(c.id);
    return (
      <div key={c.id} className="tree-row">
        <HoverLink
          href={`/clients/${c.id}`}
          className={cx("nav tree-client", c.id === activeClient && "on")}
          title={c.businessName || c.name}
          onContextMenu={
            isTeam
              ? (e) => {
                  e.preventDefault();
                  setMenu({ client: c, at: { x: e.clientX, y: e.clientY } });
                }
              : undefined
          }
        >
          <ClientMark client={c} size={20} />
          <span className="truncate">{c.name}</span>
          {c.inReview > 0 && (
            <span className="n" title={`${c.inReview} waiting for review`}>
              {c.inReview}
            </span>
          )}
        </HoverLink>
        <button type="button" className="tree-pin" onClick={() => togglePin(c.id)} title={isPinned ? "Unpin" : "Pin to top"} aria-label={`${isPinned ? "Unpin" : "Pin"} ${c.name}`}>
          {isPinned ? <PinOff size={14} /> : <Pin size={14} />}
        </button>
      </div>
    );
  };

  return (
    <div className={cx("tree", clients.length > 12 && "dense")} ref={box}>
      {pinned.length > 0 && (
        <div className="tree-group">
          <div className="tree-label">Pinned</div>
          {pinned.map(row)}
        </div>
      )}
      <div className="tree-group">
        <div className="tree-label">
          {isTeam ? (
            <Link href="/clients" title="See every client with their videos">
              All clients <span className="num">{clients.length}</span>
            </Link>
          ) : (
            <span>Clients</span>
          )}
          {isTeam && (
            <Link href="/clients/new" className="tree-add" title="Add a client" aria-label="Add a client">
              <Plus size={15} />
            </Link>
          )}
        </div>
        {groups.map((g) => {
          const rest = g.clients.filter((c) => !pins.includes(c.id));
          if (rest.length === 0) return null;
          return (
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
              {rest.map(row)}
            </div>
          );
        })}
      </div>
      {menu && (
        <ClientMenu
          key={`${menu.client.id}-${menu.at.x}-${menu.at.y}`}
          client={menu.client}
          at={menu.at}
          pinned={pins.includes(menu.client.id)}
          onPin={() => togglePin(menu.client.id)}
          onClose={closeMenu}
        />
      )}
    </div>
  );
}

/** Right-click on a client: its settings and the things you'd do for it. */
function ClientMenu({ client: c, at, pinned, onPin, onClose }: { client: TreeClient; at: { x: number; y: number }; pinned: boolean; onPin: () => void; onClose: () => void }) {
  const addVideos = useImportDrive();
  const newCampaign = useNewCampaign();
  return (
    <ContextMenu at={at} label={c.name} onClose={onClose}>
      <MenuLink icon={<Settings size={17} />} hint="Name, brand kit, folders, brief" href={`/clients/${c.id}?tab=settings`}>
        Settings
      </MenuLink>
      <MenuLink icon={<LayoutGrid size={17} />} href={`/clients/${c.id}`}>
        Videos
      </MenuLink>
      <MenuButton icon={pinned ? <PinOff size={17} /> : <Pin size={17} />} onClick={onPin}>
        {pinned ? "Unpin" : "Pin to top"}
      </MenuButton>
      <MenuLine />
      <MenuButton icon={<Video size={17} />} onClick={() => addVideos({ clientId: c.id })}>
        Add videos
      </MenuButton>
      <MenuButton icon={<FolderPlus size={17} />} onClick={() => newCampaign(c.id)}>
        New campaign
      </MenuButton>
      {(c.deliveryFolderUrl || c.assetsFolderUrl) && <MenuLine />}
      {c.deliveryFolderUrl && (
        <MenuLink icon={<FolderOpen size={17} />} href={c.deliveryFolderUrl}>
          Finished ads folder
        </MenuLink>
      )}
      {c.assetsFolderUrl && (
        <MenuLink icon={<FolderOpen size={17} />} href={c.assetsFolderUrl}>
          Footage folder
        </MenuLink>
      )}
      <MenuLine />
      <MenuAction
        icon={<Archive size={17} />}
        hint="Hide it, keep everything"
        confirm={`Archive ${c.name}?`}
        success={`${c.name} archived. Restore it from Clients.`}
        action={setClientArchived.bind(null, c.id, true)}
      >
        Archive
      </MenuAction>
    </ContextMenu>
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
              <span className="role">{roleLabel(me.role)}
                {can.manage(me) && " · Admin"}</span>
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

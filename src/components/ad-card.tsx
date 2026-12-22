"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { MessageSquare, Play, Star, X } from "lucide-react";
import type { Status } from "@/db/schema";
import { setStatus } from "@/app/actions";
import { drivePreviewUrl, driveThumbnailUrl } from "@/lib/drive";
import { STATUSES, statusTone } from "@/lib/format";
import { useToast } from "./client";
import { Tag, cx } from "./ui";

export type AdCardData = {
  id: number;
  code: string;
  title: string;
  status: Status;
  versionCount: number;
  latestFileId: string;
  openComments: number;
  winner?: boolean;
  variantNote?: string;
  /** How many variations it has. */
  variations?: number;
};

/** Only one card plays at a time. */
const PLAY_EVENT = "ch-card-play";

/** Ad in a campaign grid: play it in place, change its status, or open it for notes. */
export function AdCard({ ad, allowed }: { ad: AdCardData; allowed: Status[] }) {
  const [playing, setPlaying] = useState(false);
  const hasVideo = !!ad.latestFileId && !ad.latestFileId.startsWith("DEMO");

  useEffect(() => {
    const stop = (e: Event) => {
      if ((e as CustomEvent<number>).detail !== ad.id) setPlaying(false);
    };
    window.addEventListener(PLAY_EVENT, stop);
    return () => window.removeEventListener(PLAY_EVENT, stop);
  }, [ad.id]);

  return (
    <div className="card">
      <div className="thumb">
        {playing ? (
          <>
            <iframe
              src={drivePreviewUrl(ad.latestFileId)}
              className="absolute inset-0 size-full border-0 bg-black"
              allow="autoplay; fullscreen"
              allowFullScreen
              title={ad.title}
            />
            <button type="button" className="thumb-close" onClick={() => setPlaying(false)} aria-label="Stop playing" title="Stop">
              <X size={14} />
            </button>
          </>
        ) : (
          <>
            {hasVideo && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={driveThumbnailUrl(ad.latestFileId, 400)} alt="" loading="lazy" referrerPolicy="no-referrer" />
            )}
            {hasVideo ? (
              <button
                type="button"
                className="play"
                aria-label={`Play ${ad.title}`}
                onClick={() => {
                  window.dispatchEvent(new CustomEvent(PLAY_EVENT, { detail: ad.id }));
                  setPlaying(true);
                }}
              >
                <span>
                  <Play size={16} fill="currentColor" className="ml-0.5" />
                </span>
              </button>
            ) : (
              <Link href={`/creatives/${ad.id}`} className="play dim text-[12px]">
                No video yet
              </Link>
            )}
            {ad.versionCount > 0 && <span className="kind">V{ad.versionCount}</span>}
          </>
        )}
      </div>
      <div className="card-body">
        <Link href={`/creatives/${ad.id}`} className="group block" title="Open to watch and leave notes">
          <div className="flex items-center gap-2">
            <Tag>{ad.code}</Tag>
            {ad.winner && <Star size={12} fill="currentColor" className="shrink-0 text-amber" aria-label="Winner" />}
            <div className="spacer" />
            {ad.openComments > 0 && (
              <span className="inline-flex items-center gap-1 text-[11.5px] text-amber num">
                <MessageSquare size={11} /> {ad.openComments}
              </span>
            )}
          </div>
          <div className="card-title mt-1.5 group-hover:text-blue-text">{ad.title}</div>
          {ad.variantNote && <div className="dim mt-0.5 truncate text-[11.5px]">{ad.variantNote}</div>}
        </Link>
        {!!ad.variations && (
          <Link href={`/creatives/${ad.id}#variations`} className="link mt-1 inline-block text-[11.5px]">
            {ad.variations} variation{ad.variations === 1 ? "" : "s"}
          </Link>
        )}
        <div className="mt-2">
          <StatusMenu id={ad.id} status={ad.status} allowed={allowed} />
        </div>
      </div>
    </div>
  );
}

/** The status badge, as a menu. Only the moves the viewer's role is allowed show up. */
export function StatusMenu({ id, status, allowed }: { id: number; status: Status; allowed: Status[] }) {
  const toast = useToast();
  const [value, setValue] = useState(status);
  const [pending, start] = useTransition();
  useEffect(() => setValue(status), [status]);
  const options = STATUSES.filter((s) => s.key === status || allowed.includes(s.key));
  const label = STATUSES.find((s) => s.key === value)?.label ?? value;

  if (options.length <= 1) {
    return <span className={cx("badge", `t-${statusTone(value)}`)}>{label}</span>;
  }
  return (
    <label className={cx("badge status-menu", `t-${statusTone(value)}`, pending && "opacity-60")} title="Change status">
      {label}
      <select
        value={value}
        disabled={pending}
        aria-label="Status"
        onChange={(e) => {
          const next = e.target.value as Status;
          const before = value;
          setValue(next);
          start(async () => {
            const res = await setStatus(id, next);
            if (res?.error) {
              setValue(before);
              toast(res.error, "err");
            } else toast(`Moved to ${STATUSES.find((s) => s.key === next)?.label}`);
          });
        }}
      >
        {options.map((s) => (
          <option key={s.key} value={s.key}>
            {s.label}
          </option>
        ))}
      </select>
    </label>
  );
}

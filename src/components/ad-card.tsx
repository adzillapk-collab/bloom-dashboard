"use client";

import { useEffect, useState, useTransition } from "react";
import { MessageSquare, Play, Star, X } from "lucide-react";
import type { Status } from "@/db/schema";
import type { Stack } from "@/lib/queries";
import { setStatus } from "@/app/actions";
import { driveThumbnailUrl } from "@/lib/drive";
import { STATUSES, statusLabel, statusTone } from "@/lib/format";
import { useToast } from "./client";
import { DriveFrame } from "./drive-frame";
import { HoverLink } from "./hover-link";
import { Pick } from "./select-ads";
import { cx } from "./ui";

export type AdCardData = {
  id: number;
  title: string;
  status: Status;
  versionCount: number;
  latestFileId: string;
  openComments: number;
  winner?: boolean;
  /** One quiet line under the title. */
  meta?: string;
  /** Why a search found it. */
  why?: string;
  /** Its letter in the family, when variations are shown next to each other. */
  letter?: string;
  /** The family it stands for. More than one item shows it as a stack. */
  stack?: Stack;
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

  const variations = (ad.stack?.items.length ?? 1) - 1;

  return (
    <div className={cx("card", variations > 0 && "stacked")}>
      <Pick ads={[{ id: ad.id, status: ad.status }]} name={ad.title} />
      <div className="thumb">
        {playing ? (
          <>
            <DriveFrame fileId={ad.latestFileId} title={ad.title} autoPlay />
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
              <HoverLink href={`/creatives/${ad.id}`} className="play dim text-[13px]">
                No video yet
              </HoverLink>
            )}
            {ad.letter && <span className="letter">{ad.letter}</span>}
            {ad.versionCount > 1 && <span className="kind">V{ad.versionCount}</span>}
            {ad.openComments > 0 && (
              <span className="kind right" title={`${ad.openComments} open note${ad.openComments === 1 ? "" : "s"}`}>
                <MessageSquare size={11} /> {ad.openComments}
              </span>
            )}
            {ad.winner && (
              <span className="kind right star" title="Winner">
                <Star size={13} fill="currentColor" />
              </span>
            )}
          </>
        )}
      </div>
      <div className="card-body">
        {/* Stretched over the card: anywhere that isn't the video or a button opens the ad. */}
        <HoverLink href={`/creatives/${ad.id}`} className="card-link">
          <div className="card-title">{ad.title}</div>
        </HoverLink>
        {ad.meta && <div className="card-meta">{ad.meta}</div>}
        {ad.why && <div className="dim mt-1.5 line-clamp-2 text-[13px] leading-snug">{ad.why}</div>}
        {ad.stack && variations > 0 && (
          <HoverLink href={`/compare/${ad.stack.rootId}`} className="vrow" title="See them side by side">
            <span className="vrow-thumbs">
              {ad.stack.items.slice(0, 4).map((v) => (
                <span key={v.id} title={`${v.letter}: ${v.label} (${statusLabel(v.status)})`}>
                  {v.fileId && !v.fileId.startsWith("DEMO") && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={driveThumbnailUrl(v.fileId, 80)} alt="" loading="lazy" referrerPolicy="no-referrer" />
                  )}
                  <i className={`dot-${statusTone(v.status)}`} />
                </span>
              ))}
            </span>
            <span className="truncate">
              {variations} variation{variations === 1 ? "" : "s"}
            </span>
          </HoverLink>
        )}
        <div className="card-foot">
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
            } else if (res?.notice) {
              setValue(before);
              toast(res.notice);
            } else toast(`Moved to ${STATUSES.find((s) => s.key === next)?.label}`);
          });
        }}
      >
        {options.map((s) => (
          <option key={s.key} value={s.key} data-tone={statusTone(s.key)}>
            {s.label}
          </option>
        ))}
      </select>
    </label>
  );
}

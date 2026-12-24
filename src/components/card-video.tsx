"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Play, X } from "lucide-react";
import { driveThumbnailUrl } from "@/lib/drive";
import { DriveFrame } from "./drive-frame";
import { HoverLink } from "./hover-link";

/** Only one card plays at a time. */
const PLAY_EVENT = "ch-card-play";

/** The video on an ad's card: one click plays it right there. The rest of the card is the link (`card-link`) that opens the ad. */
export function CardVideo({ id, fileId, title, href, children }: { id: number; fileId: string; title: string; /** The ad itself. */ href: string; /** Badges over the cover, hidden while it plays. */ children?: ReactNode }) {
  const [playing, setPlaying] = useState(false);
  const hasVideo = !!fileId && !fileId.startsWith("DEMO");

  useEffect(() => {
    const stop = (e: Event) => {
      if ((e as CustomEvent<number>).detail !== id) setPlaying(false);
    };
    window.addEventListener(PLAY_EVENT, stop);
    return () => window.removeEventListener(PLAY_EVENT, stop);
  }, [id]);

  if (playing) {
    return (
      <div className="thumb">
        <DriveFrame fileId={fileId} title={title} autoPlay />
        <button type="button" className="thumb-close" onClick={() => setPlaying(false)} aria-label="Stop playing" title="Stop">
          <X size={14} />
        </button>
      </div>
    );
  }
  return (
    <div className="thumb">
      {hasVideo ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={driveThumbnailUrl(fileId, 400)} alt="" loading="lazy" referrerPolicy="no-referrer" />
          <button
            type="button"
            className="play"
            aria-label={`Play ${title}`}
            onClick={() => {
              window.dispatchEvent(new CustomEvent(PLAY_EVENT, { detail: id }));
              setPlaying(true);
            }}
          >
            <span>
              <Play size={16} fill="currentColor" className="ml-0.5" />
            </span>
          </button>
        </>
      ) : (
        <HoverLink href={href} className="play dim text-[13px]">
          No video yet
        </HoverLink>
      )}
      {children}
    </div>
  );
}

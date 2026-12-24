"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { drivePreviewUrl } from "@/lib/drive";

/** Drive's player never gets narrower than about 320px: in a smaller box its right side is cut off. */
const MIN_WIDTH = 340;

/** Drive's player filling its (positioned) parent. In a narrow one it's laid out wider, then scaled down to fit. */
export function DriveFrame({ fileId, title, autoPlay }: { fileId: string; title: string; /** Start by itself: only after a click on our own play button. */ autoPlay?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => el.clientWidth && setScale(Math.min(1, el.clientWidth / MIN_WIDTH));
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  return (
    <div ref={box} className="absolute inset-0 overflow-hidden rounded-[inherit] bg-black">
      <iframe
        src={drivePreviewUrl(fileId) + (autoPlay ? "?autoplay=1" : "")}
        className="absolute left-0 top-0 max-w-none origin-top-left border-0"
        style={{ width: `${100 / scale}%`, height: `${100 / scale}%`, transform: scale < 1 ? `scale(${scale})` : undefined }}
        allow="autoplay; fullscreen"
        allowFullScreen
        title={title}
      />
    </div>
  );
}

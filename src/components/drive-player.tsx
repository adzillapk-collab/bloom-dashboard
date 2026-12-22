"use client";

import { useEffect } from "react";
import type { Version } from "@/db/schema";
import { DriveFrame } from "./drive-frame";

/**
 * Google Drive's own player. It streams a light copy Google makes of every video, so it's fast on
 * any connection. It doesn't tell us the playback time, so notes are about the whole video.
 */
export function DrivePlayer({ version, format }: { version: Pick<Version, "id" | "number" | "driveFileId" | "notes">; format: string }) {
  const m = format.match(/(\d+)\s*[:x]\s*(\d+)/);
  const ratio = m ? Number(m[1]) / Number(m[2]) : 9 / 16;
  const box = ratio < 1 ? { height: "min(64vh, 680px)", aspectRatio: String(ratio), maxWidth: "100%" } : { width: "100%", aspectRatio: String(ratio) };

  // Free the space an earlier version of the player used for downloaded copies.
  useEffect(() => {
    if ("caches" in window) caches.delete("creative-hub-videos").catch(() => {});
  }, []);

  if (version.driveFileId.startsWith("DEMO")) {
    return (
      <div className="stage-screen">
        <div className="dim grid place-items-center text-center text-[13px]" style={box}>
          Sample version with no real video.
          <br />
          Upload a new version with a Drive link to see it here.
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="stage-screen">
        <div className="relative rounded-[10px]" style={box}>
          <DriveFrame key={version.id} fileId={version.driveFileId} title={`V${version.number}`} />
        </div>
      </div>
      {version.notes && !version.notes.startsWith("Added from Drive") && (
        <div className="stage-foot text-[13px]">
          <span className="dim">V{version.number} notes:</span> {version.notes}
        </div>
      )}
    </>
  );
}

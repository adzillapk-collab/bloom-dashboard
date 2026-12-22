import "server-only";
import { headers } from "next/headers";
import { pickDetailsFile } from "./details";

export type DriveVideo = {
  id: string;
  name: string;
  durationSec: number | null;
  width: number | null;
  height: number | null;
  sizeBytes: number | null;
};

export type DriveFolder = {
  id: string;
  name: string;
  videos: DriveVideo[];
  /** Folders inside it. Not read: open one by adding its link. */
  subfolders: { id: string; name: string }[];
  /** The folder's creatives.json (descriptions of the videos), if there is one. */
  detailsFile: { id: string; name: string } | null;
};

type ApiFile = {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  videoMediaMetadata?: { durationMillis?: string; width?: number; height?: number };
};

/**
 * The API key is restricted to our website, so server calls say which site they're for.
 * Works the same on localhost and on Vercel.
 */
async function referer() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}/`;
}

async function driveFetch(path: string, params: Record<string, string>) {
  const key = process.env.NEXT_PUBLIC_GOOGLE_API_KEY;
  if (!key) throw new Error("Add a Google API key (NEXT_PUBLIC_GOOGLE_API_KEY) to read Drive folders.");
  const url = new URL(`https://www.googleapis.com/drive/v3/${path}`);
  Object.entries({ ...params, key }).forEach(([k, v]) => url.searchParams.set(k, v));
  return fetch(url, { headers: { Referer: await referer() }, cache: "no-store" });
}

async function driveGet<T>(path: string, params: Record<string, string>): Promise<T> {
  const res = await driveFetch(path, params);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg: string = body?.error?.message ?? `Google Drive returned ${res.status}`;
    if (res.status === 404) throw new Error("Couldn't open one of those links. Check it's shared as \"Anyone with the link\".");
    if (/referer|referrer/i.test(msg)) throw new Error("The Google API key doesn't allow this website. Add it under the key's Website restrictions.");
    throw new Error(msg);
  }
  return body as T;
}

const toVideo = (f: ApiFile): DriveVideo => ({
  id: f.id,
  name: f.name,
  durationSec: f.videoMediaMetadata?.durationMillis ? Number(f.videoMediaMetadata.durationMillis) / 1000 : null,
  width: f.videoMediaMetadata?.width ?? null,
  height: f.videoMediaMetadata?.height ?? null,
  sizeBytes: f.size ? Number(f.size) : null,
});

const FILE_FIELDS = "id,name,mimeType,size,modifiedTime,videoMediaMetadata(durationMillis,width,height)";
const MAX_LINKS = 50;

/** Videos to add, from a folder or from loose files. folderId is set only when it's exactly one folder. */
export type DriveSource = Omit<DriveFolder, "id"> & { folderId: string };

/** Whatever was pasted: a folder link, one or many video links, or a mix. */
export async function readDriveSource(pasted: string): Promise<DriveSource> {
  const ids = [...new Set([...pasted.matchAll(/(?:\/folders\/|\/d\/|[?&]id=)([a-zA-Z0-9_-]{10,})/g)].map((m) => m[1]))];
  if (ids.length === 0) throw new Error("Paste a Google Drive link: a folder, or one or more videos.");
  if (ids.length > MAX_LINKS) throw new Error(`That's ${ids.length} links. Paste up to ${MAX_LINKS} at a time, or put the videos in a folder.`);

  const files = await Promise.all(ids.map((id) => driveGet<ApiFile>(`files/${id}`, { fields: FILE_FIELDS, supportsAllDrives: "true" })));
  const isFolder = (f: ApiFile) => f.mimeType === "application/vnd.google-apps.folder";
  const folders = await Promise.all(files.filter(isFolder).map((f) => readDriveFolder(f.id)));
  const loose = files.filter((f) => !isFolder(f));
  const detailsFile = pickDetailsFile(loose);
  const wrong = loose.find((f) => f !== detailsFile && !f.mimeType.startsWith("video/"));
  if (wrong) throw new Error(`"${wrong.name}" isn't a video.`);

  const videos = [...folders.flatMap((f) => f.videos), ...loose.filter((f) => f !== detailsFile).map(toVideo)];
  return {
    folderId: folders.length === 1 && loose.length === 0 ? folders[0].id : "",
    name: folders.map((f) => f.name).join(" + "),
    subfolders: folders.flatMap((f) => f.subfolders).filter((f) => !ids.includes(f.id)),
    detailsFile: detailsFile ? { id: detailsFile.id, name: detailsFile.name } : (folders.find((f) => f.detailsFile)?.detailsFile ?? null),
    // The same video can be linked and sit in a linked folder.
    videos: videos.filter((v, i) => videos.findIndex((x) => x.id === v.id) === i),
  };
}

/** Videos sitting directly in a shared folder (subfolders are listed, not opened), in name order. */
export async function readDriveFolder(folderId: string): Promise<DriveFolder> {
  const folder = await driveGet<{ id: string; name: string; mimeType: string }>(`files/${folderId}`, {
    fields: "id,name,mimeType",
    supportsAllDrives: "true",
  });
  if (folder.mimeType !== "application/vnd.google-apps.folder") throw new Error("That link is a file, not a folder.");

  const files: ApiFile[] = [];
  let pageToken = "";
  do {
    const page = await driveGet<{ files: ApiFile[]; nextPageToken?: string }>("files", {
      q: `'${folderId}' in parents and trashed = false`,
      fields: `nextPageToken,files(${FILE_FIELDS})`,
      pageSize: "1000",
      orderBy: "name_natural",
      supportsAllDrives: "true",
      includeItemsFromAllDrives: "true",
      ...(pageToken ? { pageToken } : {}),
    });
    files.push(...(page.files ?? []));
    pageToken = page.nextPageToken ?? "";
  } while (pageToken);

  // Newest wins if there are several ("creatives (1).json" after a re-upload).
  const detailsFile = pickDetailsFile(
    files.filter((f) => !f.mimeType.startsWith("application/vnd.google-apps")).sort((a, b) => (b.modifiedTime ?? "").localeCompare(a.modifiedTime ?? "")),
  );
  return {
    id: folder.id,
    name: folder.name,
    subfolders: files.filter((f) => f.mimeType === "application/vnd.google-apps.folder").map((f) => ({ id: f.id, name: f.name })),
    detailsFile: detailsFile && { id: detailsFile.id, name: detailsFile.name },
    videos: files
      .filter((f) => f.mimeType.startsWith("video/"))
      .map(toVideo),
  };
}

/** Closest standard ad format for a video's dimensions: 1080x1920 -> "9:16". */
export function formatFor(width: number | null, height: number | null, options: string[]) {
  if (!width || !height) return "";
  const ratio = width / height;
  const standard = ["9:16", "4:5", "1:1", "16:9"];
  const candidates = options.filter((o) => /^\d+:\d+$/.test(o));
  const pool = candidates.length ? candidates : standard;
  let best = pool[0];
  let bestDiff = Infinity;
  for (const o of pool) {
    const [a, b] = o.split(":").map(Number);
    const diff = Math.abs(a / b - ratio);
    if (diff < bestDiff) {
      best = o;
      bestDiff = diff;
    }
  }
  return best;
}

/** "AD - 1.mp4" -> "AD - 1", "R01_Drone_BeforeShot_V1.mp4" -> "R01 Drone BeforeShot" */
export function titleFromFileName(name: string) {
  const title = name
    .replace(/\.[a-z0-9]{2,4}$/i, "")
    .replace(/_+/g, " ")
    .replace(/\s+v\d+$/i, "") // the version is tracked separately
    .trim();
  return title || name;
}

/** A small text file's contents (the folder's creatives.json). */
export async function readDriveText(fileId: string): Promise<string> {
  let res = await driveFetch(`files/${fileId}`, { alt: "media", supportsAllDrives: "true" });
  // Google sometimes refuses downloads through the API for a while. The file's public link still works then.
  if (!res.ok) res = await fetch(`https://drive.usercontent.google.com/download?${new URLSearchParams({ id: fileId, export: "download" })}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`Couldn't open the details file (Google Drive returned ${res.status}).`);
  const len = Number(res.headers.get("content-length") ?? 0);
  if (len > 2_000_000) throw new Error("The details file is too big (over 2 MB).");
  return res.text();
}

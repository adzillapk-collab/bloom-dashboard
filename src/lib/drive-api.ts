import "server-only";
import { headers } from "next/headers";
import { pickDetailsFile } from "./details";
import { folderName, folderPath } from "./folders";

export type DriveVideo = {
  id: string;
  name: string;
  durationSec: number | null;
  width: number | null;
  height: number | null;
  sizeBytes: number | null;
  /** Subfolder of the linked folder it's in: "Fire" or "Fire › November". "" when it's directly in it. */
  folder: string;
  /** The creatives.json describing it: its own folder's, or else the nearest one above. */
  detailsFile: DetailsFile | null;
};

type DetailsFile = { id: string; name: string };

export type DriveFolder = {
  id: string;
  name: string;
  /** Everything in it and in the folders inside it. */
  videos: DriveVideo[];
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

const toVideo = (f: ApiFile, folder: string, detailsFile: DetailsFile | null): DriveVideo => ({
  id: f.id,
  name: f.name,
  durationSec: f.videoMediaMetadata?.durationMillis ? Number(f.videoMediaMetadata.durationMillis) / 1000 : null,
  width: f.videoMediaMetadata?.width ?? null,
  height: f.videoMediaMetadata?.height ?? null,
  sizeBytes: f.size ? Number(f.size) : null,
  folder,
  detailsFile,
});

const FOLDER = "application/vnd.google-apps.folder";
const FILE_FIELDS = "id,name,mimeType,size,modifiedTime,videoMediaMetadata(durationMillis,width,height)";
const MAX_LINKS = 50;
/** Subfolders opened for one link. More than this is a whole drive, not a campaign. */
const MAX_FOLDERS = 200;

/** Videos to add, from a folder or from loose files. folderId is set only when it's exactly one folder. */
export type DriveSource = Omit<DriveFolder, "id"> & { folderId: string };

/** Whatever was pasted: a folder link, one or many video links, or a mix. */
export async function readDriveSource(pasted: string): Promise<DriveSource> {
  const ids = [...new Set([...pasted.matchAll(/(?:\/folders\/|\/d\/|[?&]id=)([a-zA-Z0-9_-]{10,})/g)].map((m) => m[1]))];
  if (ids.length === 0) throw new Error("Paste a Google Drive link: a folder, or one or more videos.");
  if (ids.length > MAX_LINKS) throw new Error(`That's ${ids.length} links. Paste up to ${MAX_LINKS} at a time, or put the videos in a folder.`);

  const files = await Promise.all(ids.map((id) => driveGet<ApiFile>(`files/${id}`, { fields: FILE_FIELDS, supportsAllDrives: "true" })));
  const isFolder = (f: ApiFile) => f.mimeType === FOLDER;
  const folders = await Promise.all(files.filter(isFolder).map(readDriveFolder));
  const loose = files.filter((f) => !isFolder(f));
  const picked = pickDetailsFile(loose);
  const detailsFile = picked && { id: picked.id, name: picked.name };
  const wrong = loose.find((f) => f !== picked && !f.mimeType.startsWith("video/"));
  if (wrong) throw new Error(`"${wrong.name}" isn't a video.`);

  // A linked creatives.json also describes the videos in a linked folder.
  const videos = [
    ...folders.flatMap((f) => f.videos).map((v) => (detailsFile ? { ...v, detailsFile } : v)),
    ...loose.filter((f) => f !== picked).map((f) => toVideo(f, "", detailsFile)),
  ].sort((a, b) => Number(!a.folder) - Number(!b.folder));
  return {
    folderId: folders.length === 1 && loose.length === 0 ? folders[0].id : "",
    name: folders.map((f) => f.name).join(" + "),
    // The same video can be linked and sit in a linked folder: the one that knows its subfolder is kept.
    videos: videos.filter((v, i) => videos.findIndex((x) => x.id === v.id) === i),
  };
}

/** Just a folder's name, without reading what's in it. */
export async function readFolderInfo(folderId: string): Promise<{ id: string; name: string }> {
  const folder = await driveGet<{ id: string; name: string; mimeType: string }>(`files/${folderId}`, {
    fields: "id,name,mimeType",
    supportsAllDrives: "true",
  });
  if (folder.mimeType !== FOLDER) throw new Error("That link is a file, not a folder.");
  return folder;
}

/** The videos in a shared folder and in every folder inside it, each folder in name order. */
async function readDriveFolder(folder: { id: string; name: string }): Promise<DriveFolder> {
  const videos: DriveVideo[] = [];
  const seen = new Set([folder.id]);
  // One level at a time, ten folders at once.
  let level: { id: string; path: string; details: DetailsFile | null }[] = [{ id: folder.id, path: "", details: null }];
  while (level.length) {
    const next: typeof level = [];
    for (let i = 0; i < level.length; i += 10) {
      const batch = level.slice(i, i + 10);
      const lists = await Promise.all(batch.map((f) => listFolder(f.id)));
      lists.forEach((files, n) => {
        const { path, details } = batch[n];
        // Newest wins if there are several ("creatives (1).json" after a re-upload).
        const own = pickDetailsFile(
          files.filter((f) => !f.mimeType.startsWith("application/vnd.google-apps")).sort((a, b) => (b.modifiedTime ?? "").localeCompare(a.modifiedTime ?? "")),
        );
        const detailsFile = own ? { id: own.id, name: own.name } : details;
        for (const f of files) {
          if (f.mimeType.startsWith("video/")) videos.push(toVideo(f, path, detailsFile));
          else if (f.mimeType === FOLDER && !seen.has(f.id)) {
            seen.add(f.id);
            next.push({ id: f.id, path: folderPath(path, folderName(f.name)), details: detailsFile });
          }
        }
      });
      if (seen.size > MAX_FOLDERS + 1) throw new Error(`"${folder.name}" has more than ${MAX_FOLDERS} folders inside. Paste the link of one campaign's folder.`);
    }
    level = next;
  }
  return { id: folder.id, name: folder.name, videos };
}

/** Everything directly in a folder, in name order. */
async function listFolder(folderId: string): Promise<ApiFile[]> {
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

  return files;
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

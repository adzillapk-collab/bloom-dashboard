import { baseName } from "./match";

/**
 * creatives.json: one file per Drive folder, written by Claude alongside the ads, describing each video.
 * On import it's matched to the videos by file name and fills in what search looks through.
 */
export const DETAILS_FILE = "creatives.json";

export type VideoDetails = {
  file: string;
  summary: string;
  hook: string;
  angle: string;
  service: string;
  offer: string;
  script: string;
  onScreenText: string;
  tags: string[];
  /** Code of the ad this is a variation of, e.g. "JOHN-0040" ("" for a new ad). */
  variationOf: string;
  /** What's different from that ad. */
  change: string;
};

/** Is this Drive file the folder's details file? creatives.json, or creatives.txt if it was saved as text. */
export function isDetailsFile(name: string) {
  return /^creatives?(\s*\(\d+\))?\.(json|txt)$/i.test(name.trim());
}

/** Of a folder's files, newest first: creatives.json, or else any other JSON file, whatever it was called. */
export function pickDetailsFile<T extends { name: string }>(files: T[]): T | null {
  return files.find((f) => isDetailsFile(f.name)) ?? files.find((f) => /\.json$/i.test(f.name.trim())) ?? null;
}

const text = (v: unknown): string => (typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : Array.isArray(v) ? v.map(text).filter(Boolean).join("\n") : "");

/** Reads the file leniently: a bare list or { creatives: [...] }, ```json fences, any key casing. */
export function parseDetails(raw: string): VideoDetails[] {
  let body = raw.replace(/^﻿/, "").trim();
  const fenced = body.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) body = fenced[1].trim();
  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch {
    throw new Error(`${DETAILS_FILE} isn't valid JSON. Ask Claude to write it again as plain JSON.`);
  }
  const list = Array.isArray(data)
    ? data
    : data && typeof data === "object"
      ? (Object.values(data as Record<string, unknown>).find(Array.isArray) ?? [])
      : [];
  return (list as unknown[]).flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    // Accept "fileName", "File name", "file_name"...
    const o: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(item)) o[k.toLowerCase().replace(/[^a-z]/g, "")] = v;
    const file = text(o.file ?? o.filename ?? o.video ?? o.name);
    if (!file) return [];
    const tags = (Array.isArray(o.tags) ? o.tags.map((t: unknown) => text(t)) : text(o.tags).split(/[,\n]/))
      .map((t: string) => t.trim().replace(/^#/, ""))
      .filter(Boolean)
      .slice(0, 30);
    return [
      {
        file,
        summary: text(o.summary ?? o.description),
        hook: text(o.hook),
        angle: text(o.angle),
        service: text(o.service),
        offer: text(o.offer ?? o.cta),
        script: text(o.script ?? o.voiceover ?? o.vo),
        onScreenText: text(o.onscreentext ?? o.textonscreen ?? o.captions ?? o.text),
        tags,
        variationOf: text(o.variationof ?? o.original).toUpperCase(),
        change: text(o.change ?? o.whatsdifferent ?? o.difference),
      },
    ];
  });
}

/** The entry for a video: exact file name, then without the extension, then ignoring version tags. */
export function detailsFor(videoName: string, list: VideoDetails[]) {
  const lower = (s: string) => s.trim().toLowerCase();
  const stem = (s: string) => lower(s).replace(/\.[a-z0-9]{2,4}$/, "");
  return (
    list.find((d) => lower(d.file) === lower(videoName)) ??
    list.find((d) => stem(d.file) === stem(videoName)) ??
    list.find((d) => baseName(d.file) !== "" && baseName(d.file) === baseName(videoName)) ??
    null
  );
}

/** A value from one of our naming lists (hook, angle), matched without caring about case. "" if it isn't one. */
export function pickOption(value: string, options: string[]) {
  const v = value.trim().toLowerCase();
  return (v && options.find((o) => o.toLowerCase() === v)) || "";
}

type PromptLists = { angles: string[]; hooks: string[]; services?: string[] };

/** How creatives.json has to look. Shared by both prompts, so the import can read either. */
function detailsRules(opts: PromptLists, variationOf: string) {
  const list = (xs: string[]) => (xs.length ? xs.map((x) => `"${x}"`).join(", ") : "(none set, leave empty)");
  return `Rules for ${DETAILS_FILE}:
- Plain JSON only (no comments, no markdown), so it can be saved as ${DETAILS_FILE} or pasted straight into our dashboard.
- One entry per video. "file" must be the video's exact file name, extension included (e.g. "AD - 1.mp4"). If I rename the files, update the names here too.
- "hook" must be one of: ${list(opts.hooks)}. Use "" if none fits.
- "angle" must be one of: ${list(opts.angles)}. Use "" if none fits.${opts.services?.length ? `\n- "service" should be one of: ${list(opts.services)}.` : ""}
- "summary": one or two plain sentences on what the viewer sees and the idea of the ad.
- "script": the voiceover word for word ("" if there's none).
- "onScreenText": every text overlay, in order, one per line.
- "tags": 5 to 10 short search words: setting, season, people, style, music mood, objects shown (e.g. "before-after", "christmas", "drone shot", "testimonial").
${
  variationOf
    ? `- "variationOf": always "${variationOf}".
- "change": what's different from the original, in under 12 words (e.g. "New hook: opens on the finished house").`
    : `- "variationOf": if the video is a variation of an ad we already have, that ad's code (e.g. "JOHN-0040"). Otherwise "".
- "change": for a variation, what's different from the original in under 12 words. Otherwise "".`
}

Format:
{
  "creatives": [
    {
      "file": "AD - 1.mp4",
      "summary": "",
      "hook": "",
      "angle": "",
      "service": "",
      "offer": "",
      "script": "",
      "onScreenText": "",
      "tags": [],
      "variationOf": "${variationOf}",
      "change": ""
    }
  ]
}`;
}

/** The prompt the team pastes into Claude when making new ads, so the details file comes with them. */
export function claudePrompt(opts: PromptLists) {
  return `Along with the video ads you make in this chat, write one file named ${DETAILS_FILE} describing every video. I'll put it in the same Google Drive folder as the videos (or paste it into our dashboard) so we can search them later.

${detailsRules(opts, "")}`;
}

export type PromptAd = {
  code: string;
  title: string;
  client: string;
  service: string;
  format: string;
  angle: string;
  hook: string;
  summary: string;
  script: string;
  onScreenText: string;
  tags: string[];
  winnerNote: string;
};

/** The prompt for making variations of one ad: what it is, why it works, what's been tried, what to test. */
export function variationPrompt(opts: PromptLists & { ad: PromptAd; tried: { code: string; change: string; hook: string; winner: boolean }[]; count: number; test: string }) {
  const { ad, tried } = opts;
  const facts = [
    ["Client", ad.client],
    ["Service", ad.service],
    ["Format", ad.format],
    ["Angle", ad.angle],
    ["Hook", ad.hook],
    ["Why it works", ad.winnerNote],
    ["What the viewer sees", ad.summary],
    ["Voiceover script", ad.script],
    ["On-screen text", ad.onScreenText],
    ["Tags", ad.tags.join(", ")],
  ].filter(([, v]) => v);
  const unknown = !ad.summary && !ad.script && !ad.onScreenText;
  return `I want ${opts.count} new variation${opts.count === 1 ? "" : "s"} of a video ad that's already running well: ${ad.code} "${ad.title}".

THE ORIGINAL
${facts.map(([k, v]) => (v.includes("\n") ? `${k}:\n${v}` : `${k}: ${v}`)).join("\n")}
${unknown ? "\nWe don't have its script or description saved. Before you start, ask me for the video or what's in it.\n" : ""}
ALREADY TRIED (don't repeat these)
${tried.length ? tried.map((t) => `- ${t.code}: ${t.change || "no note"}${t.hook ? ` (hook: ${t.hook})` : ""}${t.winner ? " [this one also did well]" : ""}`).join("\n") : "- Nothing yet, these are the first variations."}

WHAT TO TEST
${opts.test || "You choose. Good candidates: a different opening 3 seconds, a different hook, a shorter cut, a different call to action."}

HOW
- Keep what makes the original work: same offer, same core idea, same brand.
- Change one clear thing per variation, so we can tell what made the difference.
- First list the ${opts.count} idea${opts.count === 1 ? "" : "s"} in one line each and wait for my OK. Then make them.
- Name the files "${ad.code} var 1.mp4", "${ad.code} var 2.mp4" and so on.

When the videos are done, also write one file named ${DETAILS_FILE} describing every video.

${detailsRules(opts, ad.code)}`;
}

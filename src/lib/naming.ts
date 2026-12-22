/** "Before / After" -> "BeforeAfter", "9:16" -> "9x16" */
export function toToken(value: string) {
  const cleaned = value.trim().replace(/(\d)\s*:\s*(\d)/g, "$1x$2");
  if (!cleaned) return "NA";
  return cleaned
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join("");
}

export function creativeCode(clientCode: string, number: number, variantLetter = "") {
  const base = `${clientCode}-${String(number).padStart(4, "0")}`;
  return variantLetter ? `${base}-${variantLetter}` : base;
}

/** CREATIVEID_FORMAT_ANGLE_HOOK_VERSION */
export function adName(opts: {
  clientCode: string;
  number: number;
  variantLetter?: string;
  format: string;
  angle: string;
  hook: string;
  version: number;
}) {
  return [
    creativeCode(opts.clientCode, opts.number, opts.variantLetter),
    toToken(opts.format),
    toToken(opts.angle),
    toToken(opts.hook),
    `V${Math.max(1, opts.version)}`,
  ].join("_");
}

/** "B".."Z", then "AA", "AB"… as a number, so the newest letter can be found. "" (the original) is 0. */
const letterIndex = (l: string) => [...l].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);

/** One past the highest letter in the family (the original counts as A), so a deleted one in the middle isn't reused. */
export function nextVariantLetter(used: string[]) {
  let n = Math.max(1, ...used.map(letterIndex)) + 1;
  let out = "";
  while (n > 0) {
    out = String.fromCharCode(65 + ((n - 1) % 26)) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

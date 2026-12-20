export const PREVIEW_LINES = 40;

const toLines = (md: string) =>
  md
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

export const clip = (lines: string[]) =>
  lines.slice(0, PREVIEW_LINES).map((l) => l.slice(0, 300));

/** Multiset line diff: lines only in `next` are added, lines only in `prev` are removed. */
export function diffLines(prev: string, next: string) {
  const left = new Map<string, number>();
  for (const l of toLines(prev)) left.set(l, (left.get(l) ?? 0) + 1);
  const added: string[] = [];
  for (const l of toLines(next)) {
    const n = left.get(l) ?? 0;
    if (n > 0) left.set(l, n - 1);
    else added.push(l);
  }
  const removed: string[] = [];
  for (const l of toLines(prev)) {
    const n = left.get(l) ?? 0;
    if (n > 0) {
      removed.push(l);
      left.set(l, n - 1);
    }
  }
  return { added, removed };
}

const tokens = (lines: string[], re: RegExp) =>
  new Set(lines.flatMap((l) => l.match(re) ?? []));

const onlyIn = (a: Set<string>, b: Set<string>) => [...a].filter((t) => !b.has(t));

const PRICE = /[$€£]\s?\d[\d,]*(?:\.\d+)?/g;
const VERSION = /\bv?\d+\.\d+\.\d+\b/g;

/** One-line summary from heuristics: price moves, new versions, new headings, else counts. */
export function summarize(added: string[], removed: string[]) {
  const counts = `+${added.length} / −${removed.length} lines`;
  const pa = tokens(added, PRICE);
  const pr = tokens(removed, PRICE);
  const newPrices = onlyIn(pa, pr);
  const oldPrices = onlyIn(pr, pa);
  if (newPrices.length || oldPrices.length) {
    const list = (t: string[]) => (t.length ? t.slice(0, 4).join(", ") : "none");
    return `Pricing changed: ${list(oldPrices)} → ${list(newPrices)} (${counts})`;
  }
  const versions = onlyIn(tokens(added, VERSION), tokens(removed, VERSION));
  if (versions.length) return `New version mentioned: ${versions[0]} (${counts})`;
  const heading = added.find((l) => /^#{1,4}\s+\S/.test(l));
  if (heading) return `New section: ${heading.replace(/^#+\s+/, "").slice(0, 80)} (${counts})`;
  return `Content changed (${counts})`;
}

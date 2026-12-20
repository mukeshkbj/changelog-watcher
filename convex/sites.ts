import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { internalMutation, internalQuery, mutation, query, type MutationCtx } from "./_generated/server";
import { clip, diffLines, summarize } from "./diff";

const MAX_SITES = 10;
const MAX_MARKDOWN = 250_000;
const MIN = 60_000;
const STALE_CHECK_MS = 2 * MIN;
const COOLDOWN_MS = 30_000;
const SEEDS = [
  "https://github.com/get-convex/convex-js/blob/main/CHANGELOG.md",
  "https://www.firecrawl.dev/pricing",
  "https://docs.convex.dev/home",
];

const hostOf = (url: string) => new URL(url).host.replace(/^www\./, "");

function parseUrl(raw: string) {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    throw new ConvexError("Enter a full URL, like https://example.com/pricing");
  }
  const h = u.hostname;
  const local = !h.includes(".") || h.startsWith("[") || /^(127|10|0)\.|^192\.168\.|^169\.254\.|^172\.(1[6-9]|2\d|3[01])\./.test(h);
  if ((u.protocol !== "http:" && u.protocol !== "https:") || local) {
    throw new ConvexError("Only public http(s) URLs can be watched.");
  }
  u.hash = "";
  return u.toString();
}

async function takeToken(ctx: MutationCtx, kind: string, max: number, windowMs: number, msg: string) {
  const recent = await ctx.db
    .query("events")
    .withIndex("by_kind", (q) => q.eq("kind", kind).gt("_creationTime", Date.now() - windowMs))
    .take(max);
  if (recent.length >= max) throw new ConvexError(msg);
  await ctx.db.insert("events", { kind });
}

async function startCheck(ctx: MutationCtx, site: Doc<"sites">) {
  const now = Date.now();
  const busy = site.checking && now - site.lastAttemptAt < STALE_CHECK_MS;
  if (busy || now - site.lastAttemptAt < COOLDOWN_MS) return false;
  await ctx.db.patch("sites", site._id, { checking: true, lastAttemptAt: now });
  await ctx.scheduler.runAfter(0, internal.scrape.run, { siteId: site._id });
  return true;
}

export const list = query({
  args: {},
  handler: (ctx) => ctx.db.query("sites").collect(),
});

export const feed = query({
  args: { siteId: v.optional(v.id("sites")) },
  handler: async (ctx, { siteId }) => {
    const rows = await (siteId
      ? ctx.db.query("changes").withIndex("by_site", (q) => q.eq("siteId", siteId))
      : ctx.db.query("changes")
    )
      .order("desc")
      .take(30);
    const sites = new Map((await ctx.db.query("sites").collect()).map((s) => [s._id, s]));
    return rows.map((c) => ({ ...c, url: sites.get(c.siteId)?.url ?? "", host: sites.get(c.siteId)?.host ?? "" }));
  },
});

export const add = mutation({
  args: { url: v.string() },
  handler: async (ctx, { url: raw }) => {
    const url = parseUrl(raw);
    if (await ctx.db.query("sites").withIndex("by_url", (q) => q.eq("url", url)).first()) {
      throw new ConvexError("Already watching that URL.");
    }
    if ((await ctx.db.query("sites").take(MAX_SITES)).length >= MAX_SITES) {
      throw new ConvexError(`The board holds ${MAX_SITES} URLs. Added URLs expire after 48 hours.`);
    }
    await takeToken(ctx, "add", 5, 60 * MIN, "Too many URLs added recently. Try again later.");
    const siteId = await ctx.db.insert("sites", {
      url,
      host: hostOf(url),
      seeded: false,
      checking: true,
      lastAttemptAt: Date.now(),
      checkCount: 0,
      changeCount: 0,
    });
    await ctx.scheduler.runAfter(0, internal.scrape.run, { siteId });
  },
});

export const checkNow = mutation({
  args: { siteId: v.optional(v.id("sites")) },
  handler: async (ctx, { siteId }) => {
    await takeToken(ctx, "check", 10, 10 * MIN, "Check limit reached (10 per 10 minutes). Try again shortly.");
    const targets = siteId ? [await ctx.db.get("sites", siteId)] : await ctx.db.query("sites").collect();
    let started = 0;
    for (const s of targets) if (s && (await startCheck(ctx, s))) started++;
    if (!started) throw new ConvexError("Already checked moments ago. Wait 30 seconds.");
  },
});

export const checkAll = internalMutation({
  args: {},
  handler: async (ctx) => {
    for (const s of await ctx.db.query("sites").collect()) await startCheck(ctx, s);
  },
});

export const get = internalQuery({
  args: { siteId: v.id("sites") },
  handler: (ctx, { siteId }) => ctx.db.get("sites", siteId),
});

export const recordSnapshot = internalMutation({
  args: { siteId: v.id("sites"), markdown: v.string(), title: v.optional(v.string()) },
  handler: async (ctx, { siteId, markdown, title }) => {
    const site = await ctx.db.get("sites", siteId);
    if (!site) return;
    const md = markdown.slice(0, MAX_MARKDOWN);
    const base = {
      checking: false,
      lastCheckedAt: Date.now(),
      lastError: undefined,
      checkCount: site.checkCount + 1,
      title: title?.trim().slice(0, 120) || site.title,
    };
    if (!md.trim()) {
      await ctx.db.patch("sites", siteId, { ...base, lastError: "Page returned no content." });
      return;
    }
    const prev = site.latestSnapshotId ? await ctx.db.get("snapshots", site.latestSnapshotId) : null;
    if (prev?.markdown === md) return void (await ctx.db.patch("sites", siteId, base));

    const { added, removed } = prev ? diffLines(prev.markdown, md) : { added: md.split("\n").map((l) => l.trim()).filter(Boolean), removed: [] };
    if (prev && !added.length && !removed.length) return void (await ctx.db.patch("sites", siteId, base));

    const snapshotId = await ctx.db.insert("snapshots", { siteId, markdown: md });
    await ctx.db.insert("changes", {
      siteId,
      kind: prev ? "change" : "baseline",
      summary: prev ? summarize(added, removed) : `Baseline captured: ${added.length} lines`,
      added: clip(added),
      removed: clip(removed),
      addedCount: added.length,
      removedCount: removed.length,
    });
    await ctx.db.patch("sites", siteId, { ...base, latestSnapshotId: snapshotId, changeCount: site.changeCount + (prev ? 1 : 0) });
  },
});

export const recordError = internalMutation({
  args: { siteId: v.id("sites"), error: v.string() },
  handler: async (ctx, { siteId, error }) => {
    if (await ctx.db.get("sites", siteId)) await ctx.db.patch("sites", siteId, { checking: false, lastError: error });
  },
});

export const seed = internalMutation({
  args: {},
  handler: async (ctx) => {
    if (await ctx.db.query("sites").first()) return;
    for (const url of SEEDS) {
      const siteId = await ctx.db.insert("sites", { url, host: hostOf(url), seeded: true, checking: true, lastAttemptAt: Date.now(), checkCount: 0, changeCount: 0 });
      await ctx.scheduler.runAfter(0, internal.scrape.run, { siteId });
    }
  },
});

export const pruneAdded = internalMutation({
  args: {},
  handler: async (ctx) => {
    const cutoff = Date.now() - 48 * 60 * MIN;
    for (const s of await ctx.db.query("sites").collect()) {
      if (s.seeded || s._creationTime > cutoff) continue;
      for (const t of ["snapshots", "changes"] as const) {
        for (const row of await ctx.db.query(t).withIndex("by_site", (q) => q.eq("siteId", s._id)).collect()) await ctx.db.delete(t, row._id);
      }
      await ctx.db.delete("sites", s._id);
    }
  },
});

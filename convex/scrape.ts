import { v } from "convex/values";
import { internal } from "./_generated/api";
import { env, internalAction } from "./_generated/server";

export const run = internalAction({
  args: { siteId: v.id("sites") },
  handler: async (ctx, { siteId }) => {
    const site = await ctx.runQuery(internal.sites.get, { siteId });
    if (!site) return;
    try {
      const key = env.FIRECRAWL_API_KEY;
      if (!key) throw new Error("FIRECRAWL_API_KEY is not set on this deployment.");
      const res = await fetch("https://api.firecrawl.dev/v2/scrape", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ url: site.url, formats: ["markdown"], onlyMainContent: true, maxAge: 0 }),
        signal: AbortSignal.timeout(90_000),
      });
      const body = await res.json();
      if (!res.ok || !body.success) throw new Error(body.error ?? `Firecrawl returned HTTP ${res.status}`);
      await ctx.runMutation(internal.sites.recordSnapshot, {
        siteId,
        markdown: body.data?.markdown ?? "",
        title: body.data?.metadata?.title,
      });
    } catch (e) {
      const error = (e instanceof Error ? e.message : "Scrape failed").slice(0, 120);
      await ctx.runMutation(internal.sites.recordError, { siteId, error });
    }
  },
});

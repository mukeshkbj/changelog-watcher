import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  sites: defineTable({
    url: v.string(),
    host: v.string(),
    title: v.optional(v.string()),
    seeded: v.boolean(),
    checking: v.boolean(),
    lastAttemptAt: v.number(),
    lastCheckedAt: v.optional(v.number()),
    lastError: v.optional(v.string()),
    checkCount: v.number(),
    changeCount: v.number(),
    latestSnapshotId: v.optional(v.id("snapshots")),
  }).index("by_url", ["url"]),

  snapshots: defineTable({
    siteId: v.id("sites"),
    markdown: v.string(),
  }).index("by_site", ["siteId"]),

  changes: defineTable({
    siteId: v.id("sites"),
    kind: v.union(v.literal("baseline"), v.literal("change")),
    summary: v.string(),
    added: v.array(v.string()),
    removed: v.array(v.string()),
    addedCount: v.number(),
    removedCount: v.number(),
  }).index("by_site", ["siteId"]),

  events: defineTable({ kind: v.string() }).index("by_kind", ["kind"]),
});

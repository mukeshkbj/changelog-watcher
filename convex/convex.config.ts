import { defineApp } from "convex/server";
import { v } from "convex/values";

export default defineApp({ env: { FIRECRAWL_API_KEY: v.optional(v.string()) } });

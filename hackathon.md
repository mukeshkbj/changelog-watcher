# Hackathon log

- **Project:** Changelog Watcher
- **Event:** Build Break
- **What it does:** Watches pricing, changelog and docs URLs with Firecrawl, diffs each new snapshot against the last, and shows the changes in a live feed.
- **Live app:** https://changelog-watcher.vercel.app
- **Repo:** https://github.com/mukeshkbj/changelog-watcher
- **Frontend:** Vercel
- **Convex deployment:** https://dutiful-caterpillar-625.convex.cloud
- **Components:** none
- **Partner stack:** convex, firecrawl
- **Convex features:** schema, indexes, queries, mutations, actions, crons, scheduled functions, realtime queries
- **Auth:** none
- **AI models:** none
- **Started:** 2026-12-20T17:02:59Z
- **Last updated:** 2026-12-20T17:05:27Z

## Partner evidence

- **Convex:** schema, queries, mutations, actions, crons, scheduled functions (`convex/schema.ts`, `convex/sites.ts`, `convex/scrape.ts`, `convex/crons.ts`)
- **Firecrawl:** scrapes each watched URL as markdown through the v2 scrape API (`convex/scrape.ts`)

## Log

### 2026-12-20 - bf32b35
Built the whole app in one session. Convex stores watched sites, snapshots and changes (`convex/schema.ts`). A Convex action calls the Firecrawl scrape API with `maxAge: 0`, because Firecrawl otherwise returns a 2-day cache and no change would ever show (`convex/scrape.ts`). A mutation stores a snapshot only when the content changed, writes a line diff with a heuristic one-line summary, and updates the site (`convex/sites.ts`, `convex/diff.ts`). A 6-hourly cron re-scrapes every URL and a daily cron expires user-added URLs (`convex/crons.ts`). "Check now" and adding a URL are rate limited with an `events` table, URLs are limited to public http(s), and the board holds at most 10. The React page subscribes with `useQuery`, so a new change shows in every open tab (`src/App.tsx`). Tested on a dev deployment: a Hacker News page produced a real diff, and the rate limits rejected repeat checks.

### 2026-12-20 - 75fecb6
Deployed. Convex functions went to a production deployment, the Firecrawl key was set as a Convex environment variable on it, and the three demo URLs were seeded (Convex JS changelog, Firecrawl pricing, Convex docs home). The Vite frontend is on Vercel with `VITE_CONVEX_URL` pointing at that deployment. On the live page I added a URL, pressed "Check now", and saw a new snapshot appear without a reload (`convex/sites.ts`, `README.md`).

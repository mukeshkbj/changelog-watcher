# Changelog Watcher

Paste a pricing page, changelog or docs URL. Firecrawl scrapes it on a schedule, Convex stores each snapshot and the diff against the last one, and a live feed shows what changed. A new change appears in every open tab without a reload.

Live: https://changelog-watcher.vercel.app

Built for [Build Break](https://buildbreak.sh) week 1 with [Convex](https://www.convex.dev) and [Firecrawl](https://firecrawl.dev). The build log is in [`hackathon.md`](./hackathon.md).

## How it works

- **Firecrawl:** `convex/scrape.ts` is a Convex action that calls `https://api.firecrawl.dev/v2/scrape` with `formats: ["markdown"]` and `maxAge: 0` (so every check is a fresh scrape, not Firecrawl's 2-day cache).
- **Convex:**
  - `convex/schema.ts`: `sites`, `snapshots`, `changes` and `events` tables, with indexes.
  - `convex/sites.ts`: queries for the board and feed, mutations for adding URLs and "Check now", and the mutation that stores a snapshot and its diff.
  - `convex/crons.ts`: re-scrapes every URL every 6 hours, and expires user-added URLs after 48 hours.
  - The React UI uses `useQuery`, so the board and feed update live.
- **Diffing:** `convex/diff.ts` compares snapshots line by line and writes a one-line summary from heuristics (price changes, new versions, new headings). No LLM is used.
- **Limits:** public http(s) URLs only, at most 10 URLs on the board, 5 URL adds per hour, 10 "Check now" requests per 10 minutes, and a 30-second cooldown per URL. There is no sign-in; the board is public.

## Run it locally

```bash
npm install
npx convex dev            # creates a dev deployment and writes .env.local
npx convex env set FIRECRAWL_API_KEY <your key>
npx convex run sites:seed # adds the 3 demo URLs
npm run dev               # or: npx vite
```

Checks: `npm run build`, `npm run lint`, `node scripts/diff.check.ts`.

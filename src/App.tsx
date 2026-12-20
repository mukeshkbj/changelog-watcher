import { useEffect, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { api } from "../convex/_generated/api";
import type { Doc, Id } from "../convex/_generated/dataModel";

const REPO = "https://github.com/mukeshkbj/changelog-watcher";

function useNow(ms = 15_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

function ago(then: number, now: number) {
  const s = Math.max(0, Math.round((now - then) / 1000));
  if (s < 45) return "just now";
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
}

function pathOf(url: string) {
  const u = new URL(url);
  return (u.pathname + u.search).replace(/\/$/, "") || "/";
}

function errorText(e: unknown) {
  return e instanceof ConvexError && typeof e.data === "string" ? e.data : "Something went wrong. Try again.";
}

function useAction<A>(fn: (args: A) => Promise<unknown>) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async (args: A) => {
    setBusy(true);
    setError("");
    try {
      await fn(args);
      return true;
    } catch (e) {
      setError(errorText(e));
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { run, error, busy };
}

function SiteCard({ site, selected, now, onSelect }: { site: Doc<"sites">; selected: boolean; now: number; onSelect: () => void }) {
  const checkNow = useMutation(api.sites.checkNow);
  const check = useAction(checkNow);
  const status = site.checking
    ? "Checking…"
    : site.lastError
      ? site.lastError
      : site.lastCheckedAt
        ? `Checked ${ago(site.lastCheckedAt, now)}`
        : "Waiting for first check";
  return (
    <li className={`site${selected ? " selected" : ""}`}>
      <button className="site-main" aria-pressed={selected} onClick={onSelect}>
        <span className="site-host">{site.host}</span>
        <span className="site-path">{pathOf(site.url)}</span>
        <span className={`site-status${site.lastError && !site.checking ? " err" : ""}`}>
          {site.checking && <i className="spin" aria-hidden />}
          {status}
          {!site.checking && !site.lastError && site.checkCount > 0 && ` · ${site.changeCount} change${site.changeCount === 1 ? "" : "s"}`}
        </span>
      </button>
      <button className="btn ghost" disabled={site.checking || check.busy} onClick={() => void check.run({ siteId: site._id })} title={check.error || "Scrape this URL now"}>
        Check
      </button>
      {check.error && <p className="note err">{check.error}</p>}
    </li>
  );
}

function AddForm({ full }: { full: boolean }) {
  const add = useAction(useMutation(api.sites.add));
  const [url, setUrl] = useState("");
  return (
    <form
      className="add"
      onSubmit={(e) => {
        e.preventDefault();
        void add.run({ url }).then((ok) => ok && setUrl(""));
      }}
    >
      <label htmlFor="url">Watch a new URL</label>
      <div className="add-row">
        <input id="url" type="url" required placeholder="https://example.com/pricing" value={url} onChange={(e) => setUrl(e.target.value)} disabled={full} />
        <button className="btn" disabled={add.busy || full}>
          {add.busy ? "Adding…" : "Watch"}
        </button>
      </div>
      {add.error ? <p className="note err">{add.error}</p> : <p className="note">{full ? "The board is full. Added URLs expire after 48 hours." : "Public http(s) pages only. Added URLs expire after 48 hours."}</p>}
    </form>
  );
}

function ChangeItem({ c, now }: { c: NonNullable<ReturnType<typeof useFeed>>[number]; now: number }) {
  const baseline = c.kind === "baseline";
  const hidden = c.addedCount - c.added.length + (c.removedCount - c.removed.length);
  return (
    <li className="change">
      <div className="change-head">
        <a href={c.url} target="_blank" rel="noreferrer">
          {c.host}
          <span>{pathOf(c.url)}</span>
        </a>
        <time dateTime={new Date(c._creationTime).toISOString()}>{ago(c._creationTime, now)}</time>
      </div>
      <p className="summary">{c.summary}</p>
      <details>
        <summary>{baseline ? "First lines captured" : `${c.addedCount} added · ${c.removedCount} removed`}</summary>
        <pre className="diff">
          {c.removed.map((l, i) => (
            <span className="rem" key={`r${i}`}>{`− ${l}\n`}</span>
          ))}
          {c.added.map((l, i) => (
            <span className={baseline ? "base" : "add-line"} key={`a${i}`}>{`${baseline ? "  " : "+ "}${l}\n`}</span>
          ))}
          {hidden > 0 && <span className="more">{`… ${hidden} more lines\n`}</span>}
        </pre>
      </details>
    </li>
  );
}

function useFeed(siteId?: Id<"sites">) {
  return useQuery(api.sites.feed, siteId ? { siteId } : {});
}

export default function App() {
  const sites = useQuery(api.sites.list);
  const [selectedId, setSelectedId] = useState<Id<"sites"> | undefined>();
  const feed = useFeed(selectedId);
  const checkAll = useAction(useMutation(api.sites.checkNow));
  const now = useNow();
  const selected = sites?.find((s) => s._id === selectedId);
  const anyChecking = sites?.some((s) => s.checking);

  return (
    <div className="page">
      <header>
        <div>
          <p className="eyebrow">
            <i className="live" aria-hidden /> Live board
          </p>
          <h1>Changelog Watcher</h1>
          <p className="lede">Paste a pricing page, changelog or docs URL. Firecrawl reads it every six hours, and what changed shows up here in every open tab.</p>
        </div>
        <div className="head-action">
          <button className="btn big" disabled={checkAll.busy || anyChecking} onClick={() => void checkAll.run({})}>
            {anyChecking ? "Checking…" : "Check now"}
          </button>
          {checkAll.error && <p className="note err">{checkAll.error}</p>}
        </div>
      </header>

      <main>
        <section aria-labelledby="watching">
          <h2 id="watching">
            Watching <span>{sites ? `${sites.length}/10` : ""}</span>
          </h2>
          {sites === undefined ? (
            <p className="note">Loading…</p>
          ) : (
            <ul className="sites">
              {sites.map((s) => (
                <SiteCard key={s._id} site={s} now={now} selected={s._id === selectedId} onSelect={() => setSelectedId(s._id === selectedId ? undefined : s._id)} />
              ))}
            </ul>
          )}
          <AddForm full={(sites?.length ?? 0) >= 10} />
        </section>

        <section aria-labelledby="changed">
          <h2 id="changed">
            What changed{" "}
            {selected && (
              <button className="chip" onClick={() => setSelectedId(undefined)}>
                {selected.host}
                {pathOf(selected.url) !== "/" && pathOf(selected.url)} ✕
              </button>
            )}
          </h2>
          {feed === undefined ? (
            <p className="note">Loading…</p>
          ) : feed.length === 0 ? (
            <p className="empty">Nothing yet. The first check of each URL records a baseline, and every later check that differs lands here.</p>
          ) : (
            <ol className="feed">
              {feed.map((c) => (
                <ChangeItem key={c._id} c={c} now={now} />
              ))}
            </ol>
          )}
        </section>
      </main>

      <footer>
        <span>
          Built for Build Break with <a href="https://www.convex.dev">Convex</a> and <a href="https://firecrawl.dev">Firecrawl</a>.
        </span>
        <a href={REPO}>Source</a>
      </footer>
    </div>
  );
}

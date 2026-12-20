import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();
crons.interval("re-scrape every watched URL", { hours: 6 }, internal.sites.checkAll);
crons.interval("expire user-added URLs", { hours: 24 }, internal.sites.pruneAdded);
export default crons;

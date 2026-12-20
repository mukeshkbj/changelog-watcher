import assert from "node:assert/strict";
import { diffLines, summarize } from "../convex/diff.ts";

const a = "# Pricing\nPro $20 / mo\nTeam $50 / mo\nsame";
const b = "# Pricing\nPro $25 / mo\nTeam $50 / mo\nsame";
const d = diffLines(a, b);
assert.deepEqual(d.added, ["Pro $25 / mo"]);
assert.deepEqual(d.removed, ["Pro $20 / mo"]);
assert.match(summarize(d.added, d.removed), /^Pricing changed: \$20 → \$25/);

const e = diffLines("## v1.2.0\nfix", "## v1.3.0\n## v1.2.0\nfix");
assert.match(summarize(e.added, e.removed), /^New version mentioned: v?1\.3\.0/);
assert.deepEqual(diffLines("x\ny", "y\nx"), { added: [], removed: [] });
console.log("diff checks pass");

import { formatCivilDate, todayLocalCivilDate } from "./lib/civil-date.js";
import { resolveRepositoryRoot } from "./lib/filesystem.js";
import { formatReport, scanRepository } from "./lib/audit.js";

// `pnpm brain:audit [--json]`: the worklist scan for the brain-audit skill.
const root = await resolveRepositoryRoot();
const report = await scanRepository(root, formatCivilDate(todayLocalCivilDate()));
console.log(process.argv.includes("--json") ? JSON.stringify(report, null, 2) : formatReport(report));

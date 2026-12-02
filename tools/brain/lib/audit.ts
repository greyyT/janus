import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { classifyPath } from "./classify.js";
import { discoverMarkdownFiles, isNotFoundError } from "./filesystem.js";

// The deterministic scan behind the brain-audit skill. It only reports;
// every change is decided with Greyy in the audit session.

export const SPLIT_WORDS = 5000;
export const WEEKLY_ROLLUP_DAYS = 61; // ~2 months
export const MONTHLY_ROLLUP_DAYS = 122; // ~4 months
// Top-level brain pages that are system records, not concept notes.
const SYSTEM_PAGES = new Set(["HOME", "Grants", "Precedents", "Working Model", "profile"]);
// A page linking to this many concept notes is a hub, not a peer.
const HUB_LINKS = 3;

export interface Page {
  path: string;
  content: string;
}

export interface AuditReport {
  today: string;
  lastAudit: string | null;
  rootNotes: { path: string; keptByDream: boolean }[];
  isolatedConcepts: string[];
  hubs: string[];
  journalsSinceLastAudit: string[];
  oversized: { path: string; words: number }[];
  logRollups: { path: string; weekly: number; monthly: number }[];
  brokenLinks: { path: string; target: string }[];
}

const titleOf = (p: string) => path.posix.basename(p, ".md");

// Wikilink targets outside fenced and inline code.
export function wikilinks(content: string): string[] {
  const prose = content.replace(/(```|~~~)[\s\S]*?\1/g, "").replace(/`[^`\n]*`/g, "");
  return [...prose.matchAll(/\[\[([^\]|#]+)/g)].map((m) => m[1].trim());
}

function resolver(allPaths: string[]) {
  const byStem = new Set(allPaths.map((p) => p.replace(/\.md$/, "")));
  const byTitle = new Map<string, string[]>();
  for (const p of allPaths) byTitle.set(titleOf(p), [...(byTitle.get(titleOf(p)) ?? []), p]);
  return (target: string): string | null => {
    if (byStem.has(target)) return `${target}.md`;
    if (byStem.has(target.replace(/\.md$/, ""))) return target.endsWith(".md") ? target : `${target}.md`;
    const matches = byTitle.get(target);
    return matches?.length === 1 ? matches[0] : null;
  };
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}

// Dated log lines: list items or headings that start with an ISO date.
export function datedEntries(content: string): string[] {
  return [...content.matchAll(/^\s*(?:[-*]|#{2,6})\s+\**(\d{4}-\d{2}-\d{2})/gm)].map((m) => m[1]);
}

export function buildReport(input: {
  today: string;
  lastAudit: string | null;
  brainPages: Page[];
  rootNotes: Page[];
  otherPaths: string[]; // tickets, journals and other link targets that exist
  journalDates: string[];
  keptNotes: Set<string>;
}): AuditReport {
  const { today, lastAudit, brainPages, rootNotes } = input;
  const resolve = resolver([...brainPages.map((p) => p.path), ...rootNotes.map((p) => p.path), ...input.otherPaths]);

  const concepts = brainPages
    .filter((p) => !p.path.slice("brain/".length).includes("/") && !SYSTEM_PAGES.has(titleOf(p.path)))
    .map((p) => p.path);
  const conceptSet = new Set(concepts);
  const linksOf = new Map(brainPages.map((p) => [p.path, wikilinks(p.content).map(resolve)]));
  const conceptLinks = (p: string) => new Set((linksOf.get(p) ?? []).filter((t): t is string => !!t && t !== p && conceptSet.has(t)));
  const hubs = concepts.filter((p) => conceptLinks(p).size >= HUB_LINKS);
  const hubSet = new Set(hubs);
  const peers = concepts.filter((p) => !hubSet.has(p));
  const isolatedConcepts = peers.filter((p) => {
    const out = [...conceptLinks(p)].some((t) => !hubSet.has(t));
    const inbound = peers.some((q) => q !== p && conceptLinks(q).has(p));
    return !out && !inbound;
  });

  const since = lastAudit ?? isoDaysBefore(today, 7);
  const journalsSinceLastAudit = input.journalDates.filter((d) => d > since && d < today).sort();

  const oversized = brainPages
    .map((p) => ({ path: p.path, words: p.content.split(/\s+/).filter(Boolean).length }))
    .filter((p) => p.words > SPLIT_WORDS)
    .sort((a, b) => b.words - a.words);

  const logRollups = brainPages
    .map((p) => {
      const ages = datedEntries(p.content).map((d) => daysBetween(d, today));
      return {
        path: p.path,
        weekly: ages.filter((a) => a > WEEKLY_ROLLUP_DAYS && a <= MONTHLY_ROLLUP_DAYS).length,
        monthly: ages.filter((a) => a > MONTHLY_ROLLUP_DAYS).length,
      };
    })
    .filter((p) => p.weekly + p.monthly > 1)
    .sort((a, b) => b.weekly + b.monthly - (a.weekly + a.monthly));

  const brokenLinks = [...brainPages, ...rootNotes].flatMap((p) =>
    wikilinks(p.content)
      .filter((t) => !/\.(?!md$)[a-z0-9]{2,5}$/i.test(t) && !resolve(t)) // attachments are not pages
      .map((target) => ({ path: p.path, target })),
  );

  return {
    today,
    lastAudit,
    rootNotes: rootNotes.map((p) => ({ path: p.path, keptByDream: input.keptNotes.has(p.path) })),
    isolatedConcepts,
    hubs,
    journalsSinceLastAudit,
    oversized,
    logRollups,
    brokenLinks,
  };
}

function isoDaysBefore(day: string, days: number): string {
  return new Date(Date.parse(day) - days * 86_400_000).toISOString().slice(0, 10);
}

async function readOptional(file: string): Promise<string | null> {
  try {
    return await readFile(file, "utf8");
  } catch (error) {
    if (isNotFoundError(error)) return null;
    throw error;
  }
}

export const LAST_AUDIT_FILE = ".janus/brain-audit/last";

export async function scanRepository(root: string, today: string): Promise<AuditReport> {
  const files = await discoverMarkdownFiles(root);
  const brainPages: Page[] = [];
  const rootNotes: Page[] = [];
  const journalDates: string[] = [];
  const otherPaths: string[] = [];
  for (const file of files) {
    const location = classifyPath(file.relativePath);
    if (location === "wiki") brainPages.push({ path: file.relativePath, content: await readFile(file.absolutePath, "utf8") });
    else if (location === "inbox") rootNotes.push({ path: file.relativePath, content: await readFile(file.absolutePath, "utf8") });
    else {
      otherPaths.push(file.relativePath);
      if (location === "journal") journalDates.push(titleOf(file.relativePath));
    }
  }
  for (const name of await readdir(path.join(root, "tickets")).catch(() => [] as string[])) {
    if (name.endsWith(".md")) otherPaths.push(`tickets/${name}`);
  }
  const kept = (await readOptional(path.join(root, ".janus/dream/kept"))) ?? "";
  const keptNotes = new Set(kept.split("\n").map((l) => l.split("\t")[1]).filter(Boolean));
  const lastAudit = (await readOptional(path.join(root, LAST_AUDIT_FILE)))?.trim() || null;
  return buildReport({ today, lastAudit, brainPages, rootNotes, otherPaths, journalDates, keptNotes });
}

export function formatReport(r: AuditReport): string {
  const list = (items: string[]) => (items.length ? items.map((i) => `- ${i}`).join("\n") : "- none");
  return [
    `# Brain audit scan ${r.today}`,
    `Last audit: ${r.lastAudit ?? "never (journals default to the last 7 days)"}`,
    "",
    `## 1. Root notes (${r.rootNotes.length})`,
    list(r.rootNotes.map((n) => `${n.path}${n.keptByDream ? " · kept by Dream" : ""}`)),
    "",
    `## 2. Concept notes with no lateral links (${r.isolatedConcepts.length})`,
    `Hubs (not counted as lateral): ${r.hubs.map(titleOf).join(", ") || "none"}`,
    list(r.isolatedConcepts),
    "",
    `## 3. Journals since last audit (${r.journalsSinceLastAudit.length})`,
    list(r.journalsSinceLastAudit.map((d) => `journal/${d}.md`)),
    "",
    `## 4. HOME and Compass`,
    "- review brain/HOME.md (not scanned)",
    "",
    `## 5. Pages over ${SPLIT_WORDS} words (${r.oversized.length}) — propose at most one split`,
    list(r.oversized.map((p) => `${p.path} · ${p.words} words`)),
    "",
    `## 6. Logs due for rollup (${r.logRollups.length})`,
    list(r.logRollups.map((p) => `${p.path} · ${p.weekly} weekly-due, ${p.monthly} monthly-due`)),
    "",
    `## 7. Broken wikilinks (${r.brokenLinks.length})`,
    list(r.brokenLinks.map((b) => `${b.path} → [[${b.target}]]`)),
  ].join("\n");
}

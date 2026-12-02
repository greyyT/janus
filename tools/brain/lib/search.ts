import { readFile } from "node:fs/promises";
import { classifyPath } from "./classify.js";
import { discoverMarkdownFiles } from "./filesystem.js";

// Keyword search over Janus's captured knowledge: promoted `brain/` pages and
// root inbox notes (journals, the archive and protected root files are out).
// Pages are split into heading sections, long sections into ~WINDOW_WORDS
// windows, and ranked with BM25. Ranking strategies are meant to grow here
// (e.g. a similarity section); callers only see `searchKnowledge` results.

export type KnowledgeSource = "brain" | "root note";

export interface SearchHit {
  path: string;
  source: KnowledgeSource;
  heading: string;
  score: number;
  snippet: string;
}

export interface Chunk {
  path: string;
  source: KnowledgeSource;
  heading: string;
  text: string;
}

const WINDOW_WORDS = 300;
const SNIPPET_CHARS = 280;
const MAX_HITS_PER_FILE = 2;
const K1 = 1.2;
const B = 0.75;

const STOPWORDS = new Set(
  "a an and are as at be but by can do does for from has have how i if in into is it its me my of on or our should so that the their then there these this to was we what when where which who why will with you your".split(
    " ",
  ),
);

export function tokenize(text: string): string[] {
  const tokens: string[] = [];
  for (const raw of text.toLowerCase().split(/[^\p{L}\p{N}]+/u)) {
    if (!raw || STOPWORDS.has(raw)) continue;
    tokens.push(stem(raw));
  }
  return tokens;
}

// Light plural folding so "notes" matches "note" and "queries" matches "query".
function stem(token: string): string {
  if (token.length > 4 && token.endsWith("ies")) return token.slice(0, -3) + "y";
  if (token.length > 3 && token.endsWith("s") && !token.endsWith("ss") && !token.endsWith("us")) return token.slice(0, -1);
  return token;
}

function stripFrontmatter(text: string): string {
  if (!text.startsWith("---\n")) return text;
  const end = text.indexOf("\n---", 4);
  return end === -1 ? text : text.slice(end + 4);
}

function titleOf(path: string): string {
  return (path.split("/").at(-1) ?? path).replace(/\.md$/, "");
}

export function chunkMarkdown(path: string, source: KnowledgeSource, content: string): Chunk[] {
  const sections: { heading: string; lines: string[] }[] = [];
  const stack: string[] = [];
  let current = { heading: "", lines: [] as string[] };
  let inFence = false;

  for (const line of stripFrontmatter(content).split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) inFence = !inFence;
    const match = inFence ? null : /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
    if (match) {
      sections.push(current);
      const level = match[1].length;
      stack.length = level - 1;
      stack[level - 1] = match[2];
      current = { heading: stack.filter(Boolean).join(" > "), lines: [] };
    } else {
      current.lines.push(line);
    }
  }
  sections.push(current);

  const chunks: Chunk[] = [];
  for (const { heading, lines } of sections) {
    const body = lines.join("\n").trim();
    if (!body && !heading) continue;
    const words = body.split(/\s+/);
    if (words.length <= WINDOW_WORDS) {
      chunks.push({ path, source, heading, text: body });
      continue;
    }
    // Long sections are cut at paragraph boundaries into windows.
    let window: string[] = [];
    let count = 0;
    for (const paragraph of body.split(/\n\s*\n/)) {
      const size = paragraph.split(/\s+/).length;
      if (count > 0 && count + size > WINDOW_WORDS) {
        chunks.push({ path, source, heading, text: window.join("\n\n") });
        window = [];
        count = 0;
      }
      window.push(paragraph);
      count += size;
    }
    if (window.length) chunks.push({ path, source, heading, text: window.join("\n\n") });
  }
  return chunks;
}

export function rankChunks(chunks: Chunk[], query: string, limit: number): SearchHit[] {
  const terms = [...new Set(tokenize(query))];
  if (!terms.length || !chunks.length) return [];

  // The page title and heading path count as part of every chunk's text.
  const docs = chunks.map((chunk) => {
    const tokens = tokenize(`${titleOf(chunk.path)} ${chunk.heading} ${chunk.text}`);
    const tf = new Map<string, number>();
    for (const token of tokens) tf.set(token, (tf.get(token) ?? 0) + 1);
    return { chunk, tf, length: tokens.length };
  });
  const avgLength = docs.reduce((sum, doc) => sum + doc.length, 0) / docs.length || 1;
  const idf = new Map<string, number>();
  for (const term of terms) {
    const df = docs.filter((doc) => doc.tf.has(term)).length;
    idf.set(term, Math.log(1 + (docs.length - df + 0.5) / (df + 0.5)));
  }

  const scored = docs
    .map((doc) => {
      let score = 0;
      for (const term of terms) {
        const f = doc.tf.get(term) ?? 0;
        if (!f) continue;
        score += (idf.get(term) ?? 0) * ((f * (K1 + 1)) / (f + K1 * (1 - B + (B * doc.length) / avgLength)));
      }
      return { doc, score };
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score);

  const perFile = new Map<string, number>();
  const hits: SearchHit[] = [];
  for (const { doc, score } of scored) {
    const seen = perFile.get(doc.chunk.path) ?? 0;
    if (seen >= MAX_HITS_PER_FILE) continue;
    perFile.set(doc.chunk.path, seen + 1);
    hits.push({
      path: doc.chunk.path,
      source: doc.chunk.source,
      heading: doc.chunk.heading,
      score: Math.round(score * 100) / 100,
      snippet: snippetFor(doc.chunk.text, terms),
    });
    if (hits.length >= limit) break;
  }
  return hits;
}

function snippetFor(text: string, terms: string[]): string {
  const flat = text.replace(/\s+/g, " ").trim();
  const lower = flat.toLowerCase();
  let at = -1;
  for (const term of terms) {
    const index = lower.indexOf(term);
    if (index !== -1 && (at === -1 || index < at)) at = index;
  }
  const start = Math.max(0, at - SNIPPET_CHARS / 3);
  const slice = flat.slice(start, start + SNIPPET_CHARS);
  return `${start > 0 ? "…" : ""}${slice}${start + SNIPPET_CHARS < flat.length ? "…" : ""}`;
}

export async function loadKnowledgeChunks(repositoryRoot: string): Promise<Chunk[]> {
  const files = await discoverMarkdownFiles(repositoryRoot);
  const chunks: Chunk[] = [];
  for (const file of files) {
    const location = classifyPath(file.relativePath);
    if (location !== "wiki" && location !== "inbox") continue;
    const content = await readFile(file.absolutePath, "utf8");
    chunks.push(...chunkMarkdown(file.relativePath, location === "wiki" ? "brain" : "root note", content));
  }
  return chunks;
}

export async function searchKnowledge(repositoryRoot: string, query: string, limit = 8): Promise<SearchHit[]> {
  return rankChunks(await loadKnowledgeChunks(repositoryRoot), query, limit);
}

export function formatSearchResults(query: string, hits: SearchHit[]): string {
  if (!hits.length) return `No captured knowledge matched "${query}". Try other words for the same idea.`;
  const lines = [`## Results by keyword`, ""];
  for (const hit of hits) {
    const where = hit.heading ? `${hit.path} § ${hit.heading}` : hit.path;
    const note = hit.source === "root note" ? " (root note: unverified)" : "";
    lines.push(`- ${where}${note}`, `  ${hit.snippet}`);
  }
  lines.push("", "Read the matching section before relying on it; snippets are not the source.");
  return lines.join("\n");
}

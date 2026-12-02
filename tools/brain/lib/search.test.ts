import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { chunkMarkdown, formatSearchResults, rankChunks, searchKnowledge, tokenize } from "./search.js";

describe("tokenize", () => {
  it("drops stopwords and folds plurals", () => {
    expect(tokenize("What are the Ideas for queries?")).toEqual(["idea", "query"]);
  });
});

describe("chunkMarkdown", () => {
  it("splits by heading path, skips frontmatter and fenced headings", () => {
    const chunks = chunkMarkdown(
      "brain/a.md",
      "brain",
      "---\ntitle: A\n---\n# Top\nintro\n## Sub\nbody\n```\n# not a heading\n```\n",
    );
    expect(chunks.map((c) => c.heading)).toEqual(["Top", "Top > Sub"]);
    expect(chunks[1].text).toContain("# not a heading");
  });

  it("windows long sections at paragraph boundaries", () => {
    const paragraph = Array.from({ length: 200 }, () => "word").join(" ");
    const chunks = chunkMarkdown("brain/b.md", "brain", `# Long\n${paragraph}\n\n${paragraph}\n\n${paragraph}`);
    expect(chunks.length).toBe(3);
    expect(chunks.every((c) => c.heading === "Long")).toBe(true);
  });
});

describe("rankChunks", () => {
  const chunks = [
    ...chunkMarkdown("brain/DNS caching.md", "brain", "# DNS caching\nResolvers cache records for the TTL."),
    ...chunkMarkdown("Load balancing.md", "root note", "# Load balancing\nRound robin spreads requests across servers."),
    ...chunkMarkdown("brain/Other.md", "brain", "# Other\nNothing relevant here at all."),
  ];

  it("ranks the matching section first and labels root notes", () => {
    const hits = rankChunks(chunks, "how does load balancing spread requests", 5);
    expect(hits[0].path).toBe("Load balancing.md");
    expect(hits[0].source).toBe("root note");
    expect(hits.some((h) => h.path === "brain/Other.md")).toBe(false);
  });

  it("matches title words even when the body lacks them", () => {
    expect(rankChunks(chunks, "caching", 5)[0].path).toBe("brain/DNS caching.md");
  });

  it("returns nothing for stopword-only queries", () => {
    expect(rankChunks(chunks, "what is the", 5)).toEqual([]);
  });

  it("formats results and an empty answer", () => {
    expect(formatSearchResults("x", [])).toContain("No captured knowledge matched");
    expect(formatSearchResults("dns", rankChunks(chunks, "dns", 5))).toContain("## Results by keyword");
  });
});

describe("searchKnowledge", () => {
  it("covers brain pages and root notes, not journals, archive or protected files", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "janus-search-"));
    await mkdir(path.join(root, "brain/archive/inbox"), { recursive: true });
    await mkdir(path.join(root, "journal"), { recursive: true });
    await writeFile(path.join(root, "AGENTS.md"), "# Janus\nzebra");
    await writeFile(path.join(root, "Zebra ideas.md"), "# Zebra ideas\nzebra");
    await writeFile(path.join(root, "brain/Zebra.md"), "# Zebra\nzebra");
    await writeFile(path.join(root, "brain/archive/inbox/Old.md"), "# Old\nzebra");
    await writeFile(path.join(root, "journal/2026-12-02.md"), "# Day\nzebra");
    const paths = (await searchKnowledge(root, "zebra")).map((h) => h.path).sort();
    expect(paths).toEqual(["Zebra ideas.md", "brain/Zebra.md"]);
  });
});

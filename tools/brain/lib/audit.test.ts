import { describe, expect, it } from "vitest";
import { buildReport, datedEntries, wikilinks, type Page } from "./audit.js";

const page = (path: string, content: string): Page => ({ path, content });

function report(brainPages: Page[], extra: Partial<Parameters<typeof buildReport>[0]> = {}) {
  return buildReport({
    today: "2026-12-02",
    lastAudit: null,
    brainPages,
    rootNotes: [],
    otherPaths: [],
    journalDates: [],
    keptNotes: new Set(),
    ...extra,
  });
}

describe("wikilinks", () => {
  it("ignores links in fenced and inline code", () => {
    expect(wikilinks("[[a|A]] `[[b]]`\n```\n[[c]]\n```\n[[d#x]]")).toEqual(["a", "d"]);
  });
});

describe("datedEntries", () => {
  it("finds dated list items and headings", () => {
    expect(datedEntries("- 2026-01-01: x\n### 2026-02-02\n- **2026-03-03** y\ntext 2026-04-04")).toEqual([
      "2026-01-01",
      "2026-02-02",
      "2026-03-03",
    ]);
  });
});

describe("buildReport", () => {
  it("treats hubs separately and flags concepts with no peer links", () => {
    const r = report([
      page("brain/Hub.md", "[[brain/A]] [[brain/B]] [[brain/C]]"),
      page("brain/A.md", "see [[brain/B]]"),
      page("brain/B.md", "text"),
      page("brain/C.md", "back to [[brain/Hub|Hub]]"),
      page("brain/HOME.md", "[[brain/C]]"),
      page("brain/projects/x/X.md", "[[brain/C]]"),
    ]);
    expect(r.hubs).toEqual(["brain/Hub.md"]);
    expect(r.isolatedConcepts).toEqual(["brain/C.md"]);
  });

  it("reports oversized pages, rollups, broken links, kept notes and journals", () => {
    const r = report(
      [
        page("brain/Big.md", "word ".repeat(5001)),
        page("brain/Log.md", "- 2026-09-01 a\n- 2026-09-15 b\n- 2026-07-01 c\n- 2026-11-30 d\n[[tickets/J-1-x]] [[Missing page]]"),
      ],
      {
        rootNotes: [page("Idea.md", "x"), page("Other.md", "y")],
        otherPaths: ["tickets/J-1-x.md"],
        journalDates: ["2026-11-20", "2026-11-28", "2026-12-01", "2026-12-02"],
        keptNotes: new Set(["Idea.md"]),
      },
    );
    expect(r.oversized).toEqual([{ path: "brain/Big.md", words: 5001 }]);
    expect(r.logRollups).toEqual([{ path: "brain/Log.md", weekly: 2, monthly: 1 }]);
    expect(r.brokenLinks).toEqual([{ path: "brain/Log.md", target: "Missing page" }]);
    expect(r.rootNotes).toEqual([
      { path: "Idea.md", keptByDream: true },
      { path: "Other.md", keptByDream: false },
    ]);
    expect(r.journalsSinceLastAudit).toEqual(["2026-11-28", "2026-12-01"]);
  });

  it("uses the last audit date for journals", () => {
    expect(report([], { lastAudit: "2026-11-15", journalDates: ["2026-11-15", "2026-11-16"] }).journalsSinceLastAudit).toEqual(["2026-11-16"]);
  });
});

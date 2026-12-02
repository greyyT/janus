import { fileURLToPath } from "node:url";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { formatSearchResults, searchKnowledge } from "../../tools/brain/lib/search.ts";

// Janus's search over its own captured knowledge (brain pages and root notes).
// When to use it is defined here and in `.pi/SYSTEM.md` (# Knowledge search).
const JANUS_ROOT = fileURLToPath(new URL("../../", import.meta.url));

export default function brainSearchExtension(pi: ExtensionAPI) {
  pi.registerTool({
    name: "brain_search",
    label: "Search Greyy's knowledge",
    description:
      "Search Greyy's captured knowledge — promoted brain pages and root inbox notes — by keyword, ranked by section. Use it before advising, explaining, suggesting ideas, or deciding on any substantive topic — Greyy's notes are often in root notes you haven't read — and before creating or merging a note. Returns file paths, section headings, and snippets; read the section before relying on it.",
    parameters: Type.Object({
      query: Type.String({ minLength: 1, description: "Topic words, e.g. 'Lanh feature ideas' or 'load balancing'." }),
      limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 20, description: "Maximum results. Default 8." })),
    }),
    async execute(_toolCallId, { query, limit }) {
      const hits = await searchKnowledge(JANUS_ROOT, query, limit ?? 8);
      return {
        content: [{ type: "text", text: formatSearchResults(query, hits) }],
        details: undefined,
      };
    },
  });
}

import { describe, expect, it } from "vitest";
import { cleanGreeting, greetingHasHistory, greetingPrompt, writeGreeting, type GreetingFacts } from "./new-chat-greeting.ts";
import { memoryNotesOnly } from "./workspace.ts";

const facts: GreetingFacts = {
  botName: "Pepper",
  notes: "Planning a March weekend in Lisbon, budget 900 EUR. Prefers walkable areas.",
  recent: [{ title: "Lisbon weekend trip plan", lines: [
    { who: "person", text: "Which of the two Alfama hotels is quieter? key sk-ant-abcdefghijklmnopqrstuvwx" },
    { who: "bot", text: "Memmo Alfama is quieter; Solar dos Mouros has the better view." },
  ] }],
};

describe("new chat greeting", () => {
  it("grounds the prompt in the bot's notes and its own latest chat, secrets scrubbed, in the person's language", () => {
    const prompt = greetingPrompt({ ...facts, language: "de" });
    expect(prompt).toContain("You are Pepper.");
    expect(prompt).toContain("Never invent a detail");
    expect(prompt).toContain("Write in German.");
    expect(prompt).toContain("budget 900 EUR");
    expect(prompt).toContain('- "Lisbon weekend trip plan"');
    expect(prompt).toContain("You: Memmo Alfama is quieter");
    expect(prompt).not.toContain("sk-ant-abcdefghijklmnopqrstuvwx");
  });

  it("keeps a short clean line and refuses boilerplate or a ramble", () => {
    expect(cleanGreeting('"Fresh start. Still torn between **Memmo** and Solar dos Mouros?"')).toBe("Fresh start. Still torn between Memmo and Solar dos Mouros?");
    expect(cleanGreeting("New chat! I remember everything from our chats.")).toBeNull();
    expect(cleanGreeting("x".repeat(400))).toBeNull();
  });

  it("writes the model's line, or the plain fallback when it is slow or fails, and nothing once someone wrote", async () => {
    const posted: string[] = [];
    const base = { facts, fallback: "Fresh start. Want to pick up where we left off on “Lisbon weekend trip plan”, or is this something new?", stillEmpty: () => true, post: (text: string) => posted.push(text) };
    expect(await writeGreeting({ ...base, generate: async () => "Fresh start. Ready to book Memmo, or is this something new?" })).toBe("written");
    expect(await writeGreeting({ ...base, waitMs: 20, generate: () => new Promise(() => {}) })).toBe("fallback");
    expect(await writeGreeting({ ...base, generate: async () => { throw new Error("engine down"); } })).toBe("fallback");
    expect(await writeGreeting({ ...base, facts: { ...facts, notes: "", recent: [] }, generate: async () => { throw new Error("never called"); } })).toBe("fallback");
    expect(await writeGreeting({ ...base, stillEmpty: () => false, generate: async () => "Hello there, friend." })).toBe("skipped");
    expect(posted).toEqual(["Fresh start. Ready to book Memmo, or is this something new?", base.fallback, base.fallback, base.fallback]);
  });

  it("reads a fresh MEMORY.md as no history, so a new bot gets the plain opener without a model call", () => {
    const seed = "# Memory\n\nDurable notes this bot keeps between tasks. The first 200 lines\nload at the start of every session: keep this file short and curated.\nLonger notes belong in memory/<topic>.md files, read on demand.\n";
    expect(memoryNotesOnly(seed)).toBe("");
    expect(greetingHasHistory({ botName: "Pepper", notes: memoryNotesOnly(seed), recent: [] })).toBe(false);
    expect(memoryNotesOnly(`${seed}\n- 2026-11-20 Prefers walkable areas.`)).toBe("- 2026-11-20 Prefers walkable areas.");
  });
});

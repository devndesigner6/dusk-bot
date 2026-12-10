// The bot's first message in a chat the person opens (/new, New chat): one short one-shot on its own engine, grounded
// only in this bot's notes and its own recent conversations with the person, with a plain line to fall back on.
import { languageName } from "./bot-intro.ts";
import { redactSecretsInText } from "./redact.ts";

export const GREETING_WAIT_MS = 5_000;
const NOTES_MAX = 1_200;
const LINE_MAX = 240;
const GREETING_MAX = 320;

export interface GreetingFacts {
  botName: string;
  language?: string;
  /** The bot's own memory notes about the person. */
  notes: string;
  /** This bot's recent conversations with the person, newest first: a title and its last few lines. */
  recent: Array<{ title: string; lines: Array<{ who: "person" | "bot"; text: string }> }>;
}

const clip = (text: string, max: number) => {
  const clean = redactSecretsInText(text).replace(/<attached-(?:image|file)\b[^>]*\/>/g, " ").replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
};

/** Worth a model call: there is something of the person's to ground it in. */
export function greetingHasHistory(facts: GreetingFacts): boolean {
  return Boolean(facts.notes.trim()) || facts.recent.length > 0;
}

export function greetingPrompt(facts: GreetingFacts): string {
  const spoken = languageName(facts.language);
  const notes = clip(facts.notes, NOTES_MAX);
  const recent = facts.recent.map((chat) => [
    `- "${clip(chat.title, 80)}"`,
    ...chat.lines.map((line) => `    ${line.who === "person" ? "They" : "You"}: ${clip(line.text, LINE_MAX)}`),
  ].join("\n"));
  return [
    `You are ${facts.botName}. The person you help just opened a fresh chat with you. Write your first message in it.`,
    "One or two short sentences, warm and specific, in your own voice, as a friend picking up where things were.",
    "Mention where you left off only from the facts below, and offer to continue it or start something new. Never invent a detail that is not below.",
    "Do not say that you remember things, and do not mention memory, notes, chats, sessions or tools. No greeting word on its own line, no quotes, no emoji, no markdown.",
    spoken ? `Write in ${spoken}.` : "Write in English.",
    "",
    notes ? `What you know about them:\n${notes}` : "",
    recent.length ? `Your latest conversations with them, newest first:\n${recent.join("\n")}` : "",
  ].filter((line, index, all) => line || all[index - 1]).join("\n").trim();
}

/** The model's reply as the message, or null when it is not a short usable line. */
export function cleanGreeting(raw: string): string | null {
  const text = raw.trim()
    .replace(/^```[\s\S]*?\n|```$/g, "")
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, "")
    .replace(/[*_#`]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (text.length < 8 || text.length > GREETING_MAX) return null;
  if (/remember (?:everything|all)|\bmemory\b|session_search/i.test(text)) return null;
  return text;
}

/** Writes the greeting: the model's line when it comes back usable within `GREETING_WAIT_MS`, else `fallback`. A chat
 * someone wrote in meanwhile gets nothing. */
export async function writeGreeting(input: {
  facts: GreetingFacts | null;
  generate: ((prompt: string, options: { signal: AbortSignal; timeoutMs: number }) => Promise<string>) | null;
  fallback: string;
  stillEmpty(): boolean;
  post(text: string): void;
  waitMs?: number;
  log?(line: string): void;
}): Promise<"written" | "fallback" | "skipped"> {
  let text: string | null = null;
  if (input.facts && input.generate && greetingHasHistory(input.facts)) {
    const wait = input.waitMs ?? GREETING_WAIT_MS;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      text = cleanGreeting(await Promise.race([
        input.generate(greetingPrompt(input.facts), { signal: controller.signal, timeoutMs: wait }),
        new Promise<never>((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(new Error("timed out")); }, wait); }),
      ]));
    } catch (error) {
      input.log?.(`new chat greeting: fell back, ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      clearTimeout(timer);
    }
  }
  if (!input.stillEmpty()) return "skipped";
  input.post(text ?? input.fallback);
  return text ? "written" : "fallback";
}

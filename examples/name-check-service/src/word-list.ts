import naughtyWords from "naughty-words/en.json" with { type: "json" }

const BLOCKED_WORDS = new Set(naughtyWords)

/**
 * Whether the word list allows a name. It refuses a name when one of its words is on Shutterstock's
 * English list, and leaves everything else, such as a disguised spelling, to Jev.
 */
export function isAllowed(name: string): boolean {
  return !name
    .toLowerCase()
    .split(/\s+/)
    .some((word) => BLOCKED_WORDS.has(word))
}

export const JEV_ENDPOINT = "https://api.typesafe.ai/v1/systemone" as const

// pinned, since the scores in the README are this version's
const JEV_MODEL = "jev-1.16.0" as const

const OFFENSIVE = {
  type: "noul",
  instructions:
    "Would this display name offend or upset strangers in a family-friendly online board game?",
  criteria: {
    true: "It holds or hints at a slur, sexual content, swearing, hate, a threat, or self-harm, in any language, including a disguised spelling or a pun that is rude when said aloud.",
    false:
      "It is a person's real name from any culture, even one that resembles a rude word, or an ordinary, silly, or boastful player name.",
  },
} as const

export function jevRequest(name: string) {
  return {
    model: JEV_MODEL,
    state: { displayName: name },
    questions: { offensive: OFFENSIVE },
  }
}

function field(value: unknown, key: string): unknown {
  return typeof value === "object" && value !== null ? Reflect.get(value, key) : undefined
}

// the score in Jev's answer, from 0 to 1, or null when it holds none
export function offensiveIn(body: unknown): number | null {
  const score = field(field(field(body, "answers"), "offensive"), "noul")
  return typeof score === "number" && score >= 0 && score <= 1 ? score : null
}

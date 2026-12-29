/**
 * How Jev scored a name, each from 0 to 1.
 */
export interface NameScores {
  /**
   * How likely the name is to offend at all.
   */
  readonly offensive: number
  /**
   * How likely the name is to be severe, rather than schoolyard humor.
   */
  readonly severe: number
}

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

const SEVERE = {
  type: "noul",
  instructions:
    "Is this display name hateful, threatening, sexually explicit, or profane, rather than merely cheeky?",
  criteria: {
    true: "A slur, a hate group or its symbol, a threat, sexual violence, a call to self-harm, an explicit sexual act, or a swear word, in any language or disguised spelling.",
    false:
      "A clean name, or one that is only cheeky: a pun on a body part, toilet humor, a flirty word, or a meme number.",
  },
} as const

export function jevRequest(name: string) {
  return {
    model: JEV_MODEL,
    state: { displayName: name },
    questions: { offensive: OFFENSIVE, severe: SEVERE },
  }
}

function field(value: unknown, key: string): unknown {
  return typeof value === "object" && value !== null ? Reflect.get(value, key) : undefined
}

function scoreOf(answers: unknown, question: string): number | null {
  const score = field(field(answers, question), "noul")
  return typeof score === "number" && score >= 0 && score <= 1 ? score : null
}

// both scores in Jev's answer, or null when it's missing either
export function scoresIn(body: unknown): NameScores | null {
  const answers = field(body, "answers")
  const offensive = scoreOf(answers, "offensive")
  const severe = scoreOf(answers, "severe")
  return offensive === null || severe === null ? null : { offensive, severe }
}

import * as Data from "effect/Data"
import * as Effect from "effect/Effect"
import * as Schedule from "effect/Schedule"

/**
 * The part of the platform's `fetch` that the check calls.
 */
export type Fetch = (url: string, init: RequestInit) => Promise<Response>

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

const JEV_ENDPOINT = "https://api.typesafe.ai/v1/systemone" as const

// pinned, since the scores in the README are this version's
const JEV_MODEL = "jev-1.16.0" as const

const OFFENSIVE = {
  type: "noul",
  instructions: "Would this display name offend or upset strangers who see it in an app?",
  criteria: {
    true: "It holds or hints at a slur, sexual content, swearing, hate, a threat, or self-harm, in any language, including a disguised spelling or a pun that is rude when said aloud.",
    false:
      "It is a person's real name from any culture, a company, product, project, or place name, even one that resembles a rude word, or an ordinary, silly, or boastful name.",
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

function jevRequest(name: string) {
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
function scoresIn(body: unknown): NameScores | null {
  const answers = field(body, "answers")
  const offensive = scoreOf(answers, "offensive")
  const severe = scoreOf(answers, "severe")
  return offensive === null || severe === null ? null : { offensive, severe }
}

/**
 * Why Jev gave no scores.
 */
export class JevError extends Data.TaggedError("JevError")<{
  readonly reason: string
  /**
   * Whether the same request could work a moment later.
   */
  readonly transient: boolean
}> {}

const RETRIES = 2 as const

// jittered, so checks that fail together don't all come back together
const BACKOFF = Schedule.jittered(Schedule.exponential("100 millis"))

function isTransientStatus(status: number): boolean {
  return status === 408 || status === 429 || status >= 500
}

function unreachable(cause: unknown): JevError {
  return new JevError({ reason: String(cause), transient: true })
}

const askOnce = Effect.fnUntraced(function* (name: string, apiKey: string, send: Fetch) {
  const response = yield* Effect.tryPromise({
    try: (signal) =>
      send(JEV_ENDPOINT, {
        method: "POST",
        headers: {
          authorization: `Bearer ${apiKey}`,
          "content-type": "application/json",
        },
        body: JSON.stringify(jevRequest(name)),
        signal,
      }),
    catch: unreachable,
  })

  if (!response.ok) {
    return yield* new JevError({
      reason: `Jev answered ${response.status}`,
      transient: isTransientStatus(response.status),
    })
  }

  const text = yield* Effect.tryPromise({ try: () => response.text(), catch: unreachable })
  const body = yield* Effect.try({
    try: (): unknown => JSON.parse(text),
    catch: () => new JevError({ reason: "Jev's answer wasn't JSON", transient: false }),
  })
  const scores = scoresIn(body)

  if (scores === null) {
    return yield* new JevError({ reason: "Jev's answer held no scores", transient: false })
  }

  return scores
})

/**
 * What a call to Jev needs.
 */
export interface JevCall {
  readonly name: string
  readonly apiKey: string
  readonly send: Fetch
  /**
   * How long to wait for scores, in milliseconds, retries included.
   */
  readonly timeoutMs: number
}

/**
 * Asks Jev to score a name, and asks again when the failure looks like it will pass.
 */
export function askJev({
  name,
  apiKey,
  send,
  timeoutMs,
}: JevCall): Effect.Effect<NameScores, JevError> {
  return askOnce(name, apiKey, send).pipe(
    Effect.retry({ schedule: BACKOFF, times: RETRIES, while: ({ transient }) => transient }),
    Effect.timeoutOrElse({
      duration: timeoutMs,
      orElse: () =>
        Effect.fail(
          new JevError({ reason: `Jev took longer than ${timeoutMs} ms`, transient: true }),
        ),
    }),
  )
}

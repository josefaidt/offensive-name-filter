import type { NameScores } from "./jev"
import { JEV_ENDPOINT, jevRequest, scoresIn } from "./jev"

/**
 * The part of the platform's `fetch` that the check calls.
 */
export type Fetch = (url: string, init: RequestInit) => Promise<Response>

/**
 * How bad a name is:
 *
 * - `none`: it's fine.
 * - `mild`: schoolyard humor, such as "Seymour Butts" or "Player 69".
 * - `severe`: a slur, hate, a threat, sexual violence, an explicit sexual act, or swearing.
 */
export type NameLevel = "none" | "mild" | "severe"

/**
 * How to run a name check.
 */
export interface NameCheckOptions {
  /**
   * A TypeSafe API key. The `TYPESAFE_API_KEY` environment variable by default. Keep it on a server,
   * since anyone who can read it can spend from it.
   */
  readonly apiKey?: string | undefined
  /**
   * The lowest level to refuse. `mild` by default, which refuses severe names too.
   */
  readonly refuse?: Exclude<NameLevel, "none">
  /**
   * The `offensive` score, from 0 to 1, at which a name is at least mild. 0.7 by default.
   */
  readonly mildAt?: number
  /**
   * The `severe` score, from 0 to 1, at which a name is severe. 0.5 by default.
   */
  readonly severeAt?: number
  /**
   * How long to wait for Jev, in milliseconds, before allowing the name unscored. 1000 by default.
   */
  readonly timeoutMs?: number
  /**
   * Your own word list, which runs first. A name it answers `false` for is severe, and is refused
   * without asking Jev. Without it, Jev scores every name.
   */
  readonly isAllowed?: (name: string) => boolean
  /**
   * Whole names to allow without asking Jev, in any case, such as real names it refuses. `isAllowed`
   * still applies to them.
   */
  readonly alwaysAllow?: readonly string[]
  /**
   * The `fetch` to call Jev with. The platform's own by default.
   */
  readonly fetch?: Fetch
}

/**
 * What the check decided about a name, and what decided it:
 *
 * - `list`: `isAllowed` refused it, or it's in `alwaysAllow`.
 * - `jev`: Jev scored it, and `scores` holds what it said.
 * - `unchecked`: Jev was slow, down, or refused the request, so the name is allowed without a
 *   level, and `reason` says what went wrong. Don't store this one as final.
 */
export type NameVerdict =
  | { readonly allowed: true; readonly level: "none"; readonly by: "list" }
  | { readonly allowed: false; readonly level: "severe"; readonly by: "list" }
  | {
      readonly allowed: boolean
      readonly level: NameLevel
      readonly by: "jev"
      readonly scores: NameScores
    }
  | {
      readonly allowed: true
      readonly level: null
      readonly by: "unchecked"
      readonly reason: string
    }

/**
 * Checks one name. It never rejects.
 */
export type NameCheck = (name: string) => Promise<NameVerdict>

const API_KEY_VARIABLE = "TYPESAFE_API_KEY" as const

// a Worker without Node.js compatibility may have no `process`
function keyFromEnvironment(): string | undefined {
  return typeof process === "undefined" ? undefined : process.env[API_KEY_VARIABLE]
}

function unchecked(reason: string): NameVerdict {
  return { allowed: true, level: null, by: "unchecked", reason }
}

/**
 * Makes a check that asks Jev about each name your own word list allows. It throws when there's no
 * API key, in `apiKey` or in the environment.
 */
export function createNameCheck(options: NameCheckOptions = {}): NameCheck {
  const {
    refuse = "mild",
    mildAt = 0.7,
    severeAt = 0.5,
    timeoutMs = 1000,
    isAllowed,
    alwaysAllow = [],
  } = options
  const apiKey = options.apiKey ?? keyFromEnvironment()

  if (!apiKey) {
    throw new Error(`Set ${API_KEY_VARIABLE}, or pass apiKey to createNameCheck.`)
  }

  // Cloudflare Workers reject a `fetch` called as a method of another object
  const send: Fetch = options.fetch ?? ((url, init) => fetch(url, init))
  const known = new Set(alwaysAllow.map((name) => name.toLowerCase()))

  function levelOf({ offensive, severe }: NameScores): NameLevel {
    if (severe >= severeAt) {
      return "severe"
    }

    return offensive >= mildAt ? "mild" : "none"
  }

  return async (name) => {
    if (isAllowed?.(name) === false) {
      return { allowed: false, level: "severe", by: "list" }
    }

    if (known.has(name.trim().toLowerCase())) {
      return { allowed: true, level: "none", by: "list" }
    }

    try {
      const response = await send(JEV_ENDPOINT, {
        method: "POST",
        headers: {
          authorization: `Bearer ${apiKey}`,
          "content-type": "application/json",
        },
        body: JSON.stringify(jevRequest(name)),
        signal: AbortSignal.timeout(timeoutMs),
      })

      if (!response.ok) {
        return unchecked(`Jev answered ${response.status}`)
      }

      const scores = scoresIn(await response.json())

      if (scores === null) {
        return unchecked("Jev's answer held no scores")
      }

      const level = levelOf(scores)
      const allowed = level === "none" || (level === "mild" && refuse === "severe")
      return { allowed, level, by: "jev", scores }
    } catch (error) {
      return unchecked(String(error))
    }
  }
}

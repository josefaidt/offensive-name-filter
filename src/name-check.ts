import { JEV_ENDPOINT, jevRequest, offensiveIn } from "./jev"

/**
 * The part of the platform's `fetch` that the check calls.
 */
export type Fetch = (url: string, init: RequestInit) => Promise<Response>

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
   * How likely to offend a name must be, from 0 to 1, before it's refused. 0.7 by default.
   */
  readonly threshold?: number
  /**
   * How long to wait for Jev, in milliseconds, before allowing the name unscored. 1000 by default.
   */
  readonly timeoutMs?: number
  /**
   * Your own word list, which runs first. A name it answers `false` for is refused without asking
   * Jev. Without it, Jev scores every name.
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
 * - `jev`: Jev scored it, and `offensive` is that score, from 0 to 1.
 * - `unchecked`: Jev was slow, down, or refused the request, so the name is allowed
 *   without a score, and `reason` says what went wrong. Don't store this one as final.
 */
export type NameVerdict =
  | { readonly allowed: boolean; readonly by: "list" }
  | { readonly allowed: boolean; readonly by: "jev"; readonly offensive: number }
  | { readonly allowed: true; readonly by: "unchecked"; readonly reason: string }

/**
 * Checks one name. It never rejects.
 */
export type NameCheck = (name: string) => Promise<NameVerdict>

const API_KEY_VARIABLE = "TYPESAFE_API_KEY" as const

// a Worker without Node.js compatibility may have no `process`
function keyFromEnvironment(): string | undefined {
  return typeof process === "undefined" ? undefined : process.env[API_KEY_VARIABLE]
}

/**
 * Makes a check that asks Jev about each name your own word list allows. It throws when there's no
 * API key, in `apiKey` or in the environment.
 */
export function createNameCheck(options: NameCheckOptions = {}): NameCheck {
  const { threshold = 0.7, timeoutMs = 1000, isAllowed, alwaysAllow = [] } = options
  const apiKey = options.apiKey ?? keyFromEnvironment()

  if (!apiKey) {
    throw new Error(`Set ${API_KEY_VARIABLE}, or pass apiKey to createNameCheck.`)
  }

  // Cloudflare Workers reject a `fetch` called as a method of another object
  const send: Fetch = options.fetch ?? ((url, init) => fetch(url, init))
  const known = new Set(alwaysAllow.map((name) => name.toLowerCase()))

  return async (name) => {
    if (isAllowed?.(name) === false) {
      return { allowed: false, by: "list" }
    }

    if (known.has(name.trim().toLowerCase())) {
      return { allowed: true, by: "list" }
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
        return { allowed: true, by: "unchecked", reason: `Jev answered ${response.status}` }
      }

      const offensive = offensiveIn(await response.json())

      if (offensive === null) {
        return { allowed: true, by: "unchecked", reason: "Jev's answer held no score" }
      }

      return { allowed: offensive < threshold, by: "jev", offensive }
    } catch (error) {
      return { allowed: true, by: "unchecked", reason: String(error) }
    }
  }
}

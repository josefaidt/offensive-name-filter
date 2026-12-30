import type { NameCheck, NameVerdict } from "player-name-filter"
import { Effect, Schema } from "effect"

/**
 * A name to check, and who asked.
 */
export const NameRequest = Schema.Struct({
  /**
   * The name, up to 50 characters, since a longer one costs more to check.
   */
  name: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(50)),
  /**
   * Whose rate limit the check counts toward, such as an account's ID or an IP address. Pass
   * something a player can't change at will.
   */
  player: Schema.String.check(Schema.isMinLength(1)),
})
export type NameRequest = typeof NameRequest.Type

/**
 * The package's verdict, or `limit` when the player has asked about too many new names in the last
 * minute. That name is refused, so spending the limit never gets a bad name through.
 */
export type ServiceVerdict =
  | NameVerdict
  | { readonly allowed: false; readonly level: null; readonly by: "limit" }

/**
 * A verdict from Jev, the only kind that's saved.
 */
export const SavedVerdict = Schema.Struct({
  allowed: Schema.Boolean,
  level: Schema.Literals(["none", "mild", "severe"]),
  by: Schema.Literal("jev"),
  scores: Schema.Struct({ offensive: Schema.Number, severe: Schema.Number }),
})
export type SavedVerdict = typeof SavedVerdict.Type

/**
 * What a check needs, which the Worker takes from its bindings and a test stands in for.
 */
export interface CheckNameParts<R> {
  /**
   * The word list.
   */
  readonly isAllowed: (name: string) => boolean
  /**
   * The verdict saved for a name, or `null` when there's none.
   */
  readonly saved: (name: string) => Effect.Effect<SavedVerdict | null, never, R>
  /**
   * Saves a verdict without holding up the answer.
   */
  readonly save: (name: string, verdict: SavedVerdict) => Effect.Effect<void, never, R>
  /**
   * Counts one question to Jev toward a player's limit, and says whether they're still under it.
   */
  readonly underLimit: (player: string) => Effect.Effect<boolean, never, R>
  /**
   * The check that asks Jev.
   */
  readonly askJev: NameCheck
}

/**
 * Checks a name in order of cost: the word list, then the saved verdicts, then Jev. Only a question
 * to Jev counts toward the limit, so a player can always use a name that was checked before.
 */
export function makeCheckName<R>({
  isAllowed,
  saved,
  save,
  underLimit,
  askJev,
}: CheckNameParts<R>) {
  return Effect.fn("checkName")(function* ({
    name,
    player,
  }: NameRequest): Effect.fn.Return<ServiceVerdict, never, R> {
    if (!isAllowed(name)) {
      return { allowed: false, level: "severe", by: "list" }
    }

    const known = yield* saved(name)

    if (known !== null) {
      return known
    }

    if (!(yield* underLimit(player))) {
      return { allowed: false, level: null, by: "limit" }
    }

    const verdict = yield* Effect.promise(() => askJev(name))

    // an unchecked name is asked about again next time
    if (verdict.by === "jev") {
      yield* save(name, verdict)
    }

    return verdict
  })
}

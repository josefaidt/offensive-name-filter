import type { NameCheck, NameVerdict } from "offensive-name-filter"
import { Effect, Schema } from "effect"

/**
 * A name to check.
 */
export const NameRequest = Schema.Struct({
  /**
   * The name, up to 50 characters, since a longer one costs more to check.
   */
  name: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(50)),
})
export type NameRequest = typeof NameRequest.Type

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
   * The check that asks Jev.
   */
  readonly askJev: NameCheck
}

/**
 * Checks a name in order of cost: the word list, then the saved verdicts, then Jev.
 */
export function makeCheckName<R>({ isAllowed, saved, save, askJev }: CheckNameParts<R>) {
  return Effect.fn("checkName")(function* ({
    name,
  }: NameRequest): Effect.fn.Return<NameVerdict, never, R> {
    if (!isAllowed(name)) {
      return { allowed: false, level: "severe", by: "list" }
    }

    const known = yield* saved(name)

    if (known !== null) {
      return known
    }

    const verdict = yield* Effect.promise(() => askJev(name))

    // an unchecked name is asked about again next time
    if (verdict.by === "jev") {
      yield* save(name, verdict)
    }

    return verdict
  })
}

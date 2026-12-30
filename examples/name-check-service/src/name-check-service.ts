import type { NameRequest as NameRequestType } from "./check-name"
import type { RuntimeContext } from "alchemy/RuntimeContext"
import type { NameVerdict } from "offensive-name-filter"
import * as Cloudflare from "@alchemy.run/cloudflare"
import { Config, Effect, Redacted, Schema } from "effect"
import { createNameCheck } from "offensive-name-filter"
import { makeCheckName, NameRequest, SavedVerdict } from "./check-name"
import { isAllowed } from "./word-list"

// change this when you change the options below or upgrade the package, so old verdicts aren't used
const VERDICTS_VERSION = "2" as const

const NINETY_DAYS = 90 * 24 * 60 * 60

const Verdicts = Cloudflare.KV.Namespace("NameVerdicts")

const SavedVerdictJson = Schema.fromJsonString(SavedVerdict)

// hashed, since KV refuses some names as keys, such as "." and any over 512 bytes
async function keyFor(name: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(name))
  return `${VERDICTS_VERSION}:${new Uint8Array(digest).toHex()}`
}

/**
 * Checks names for the other Workers on the account, which call `checkName` through a service
 * binding. It has no public address.
 */
export class NameCheckService extends Cloudflare.Worker<
  NameCheckService,
  {
    checkName: (request: NameRequestType) => Effect.Effect<NameVerdict, never, RuntimeContext>
  }
>()("NameCheckService") {}

export default NameCheckService.make(
  {
    main: import.meta.url,
    workersDev: false,
    observability: { enabled: true },
  },
  Effect.gen(function* () {
    const apiKey = yield* Config.Redacted("TYPESAFE_API_KEY")
    const verdicts = yield* Cloudflare.KV.ReadWriteNamespace(Verdicts)

    const checkName = makeCheckName({
      isAllowed,

      saved: (name) =>
        Effect.gen(function* () {
          const key = yield* Effect.promise(() => keyFor(name))
          const json = yield* verdicts.get(key)
          return json === null ? null : yield* Schema.decodeEffect(SavedVerdictJson)(json)
        }).pipe(
          Effect.catch((error) =>
            Effect.as(Effect.logWarning("Couldn't read a saved verdict", error), null),
          ),
        ),

      save: (name, verdict) =>
        Effect.gen(function* () {
          const key = yield* Effect.promise(() => keyFor(name))
          const json = yield* Schema.encodeEffect(SavedVerdictJson)(verdict)
          yield* verdicts.put(key, json, { expirationTtl: NINETY_DAYS })
        }).pipe(
          Effect.catch((error) => Effect.logWarning("Couldn't save a verdict", error)),
          Cloudflare.waitUntil,
          Effect.asVoid,
        ),

      askJev: createNameCheck({ apiKey: Redacted.value(apiKey) }),
    })

    return {
      // another Worker's call isn't type checked, so its input is decoded here
      checkName: (request: NameRequestType) =>
        Schema.decodeUnknownEffect(NameRequest)(request).pipe(
          Effect.orDie,
          Effect.flatMap(checkName),
        ),
    }
  }).pipe(Effect.provide(Cloudflare.KV.ReadWriteNamespaceBinding)),
)

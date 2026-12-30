import * as Cloudflare from "@alchemy.run/cloudflare"
import { Effect, Option, Schema } from "effect"
import { HttpServerRequest } from "effect/http/HttpServerRequest"
import * as HttpServerResponse from "effect/http/HttpServerResponse"
import { NameRequest } from "./check-name"
import { NameCheckService } from "./name-check-service"

/**
 * Stands in for your game's own Worker. It answers `/check-name?name=Ada` by calling the name check
 * over RPC, and counts each visitor's IP address toward the limit.
 */
export default class Api extends Cloudflare.Worker<Api>()(
  "Api",
  {
    main: import.meta.url,
    // no public address until you add a `domain`, as the README describes
    workersDev: false,
    dev: { port: 8787 },
  },
  Effect.gen(function* () {
    const names = yield* Cloudflare.Workers.bindWorker(NameCheckService)

    return {
      fetch: Effect.gen(function* () {
        const request = yield* HttpServerRequest
        const url = new URL(request.url, "http://api")

        if (url.pathname !== "/check-name") {
          return HttpServerResponse.text("Not found", { status: 404 })
        }

        const asked = Schema.decodeUnknownOption(NameRequest)({
          name: url.searchParams.get("name"),
          // Cloudflare sets this header, so a visitor can't make it up
          player: request.headers["cf-connecting-ip"] ?? "local",
        })

        if (Option.isNone(asked)) {
          return HttpServerResponse.text("Pass a name of 1 to 50 characters", { status: 400 })
        }

        const verdict = yield* names.checkName(asked.value)
        return HttpServerResponse.jsonUnsafe(verdict, {
          status: verdict.by === "limit" ? 429 : 200,
        })
      }),
    }
  }),
) {}

import * as Cloudflare from "@alchemy.run/cloudflare"
import { Effect, Option, Schema } from "effect"
import { HttpServerRequest } from "effect/http/HttpServerRequest"
import * as HttpServerResponse from "effect/http/HttpServerResponse"
import { NameRequest } from "./check-name"
import { CHECK_NAME_PATH, domain, hostOn } from "./domain"
import { NameCheckService } from "./name-check-service"

/**
 * Stands in for your game's own Worker. It answers `/check-name?name=Ada` by calling the name check
 * over RPC.
 */
export default class Api extends Cloudflare.Worker<Api>()(
  "Api",
  domain.pipe(
    Effect.map((name) => ({
      main: import.meta.url,
      // a workers.dev address would let a flood around the domain's rate limit
      workersDev: false,
      dev: { port: 8787 },
      ...(name === null ? {} : { domain: hostOn(name) }),
    })),
  ),
  Effect.gen(function* () {
    const names = yield* Cloudflare.Workers.bindWorker(NameCheckService)

    return {
      fetch: Effect.gen(function* () {
        const request = yield* HttpServerRequest
        const url = new URL(request.url, "http://api")

        if (url.pathname !== CHECK_NAME_PATH) {
          return HttpServerResponse.text("Not found", { status: 404 })
        }

        const asked = Schema.decodeUnknownOption(NameRequest)({
          name: url.searchParams.get("name"),
        })

        if (Option.isNone(asked)) {
          return HttpServerResponse.text("Pass a name of 1 to 50 characters", { status: 400 })
        }

        const verdict = yield* names.checkName(asked.value)
        return HttpServerResponse.jsonUnsafe(verdict)
      }),
    }
  }),
) {}

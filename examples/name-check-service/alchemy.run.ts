import * as Cloudflare from "@alchemy.run/cloudflare"
import * as Alchemy from "alchemy"
import { Effect, Layer } from "effect"
import Api from "./src/api"
import { domain } from "./src/domain"
import NameCheckServiceLive from "./src/name-check-service"
import { networkLimit } from "./src/network-limit"

// `alchemy dev` keeps its state in `.alchemy`, so it needs no Cloudflare account
const state = Layer.unwrap(
  Alchemy.ALCHEMY_DEV.pipe(
    Effect.map((dev) => (dev ? Alchemy.localState() : Cloudflare.state())),
    Effect.orDie,
  ),
)

export default Alchemy.Stack(
  "NameCheckService",
  {
    providers: Cloudflare.providers(),
    state,
  },
  Effect.gen(function* () {
    const api = yield* Api
    const dev = yield* Alchemy.ALCHEMY_DEV
    const onDomain = yield* domain

    if (!dev && onDomain !== null) {
      yield* networkLimit(onDomain)
    }

    return { url: api.url }
  }).pipe(Effect.provide(NameCheckServiceLive)),
)

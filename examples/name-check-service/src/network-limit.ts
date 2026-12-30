import * as Cloudflare from "@alchemy.run/cloudflare"
import { Effect } from "effect"
import { CHECK_NAME_PATH, hostOn } from "./domain"

/**
 * Has Cloudflare block an IP address that floods the name check, before a request reaches the
 * Worker. It fits the Free plan, which allows one rule, counted and blocked for 10 seconds. It
 * replaces every rate limiting rule that `domain` already has.
 */
export const networkLimit = Effect.fn(function* (domain: string) {
  return yield* Cloudflare.Ruleset.Ruleset("NameCheckLimit", {
    zone: Cloudflare.Zone.Zone.lookup({ name: domain }),
    phase: "http_ratelimit",
    rules: [
      {
        description: "Limit name checks by IP address",
        expression: `http.host eq "${hostOn(domain)}" and http.request.uri.path eq "${CHECK_NAME_PATH}"`,
        action: "block",
        ratelimit: {
          characteristics: ["cf.colo.id", "ip.src"],
          period: 10,
          requestsPerPeriod: 20,
          mitigationTimeout: 10,
        },
      },
    ],
  })
})

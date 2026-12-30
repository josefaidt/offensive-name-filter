# Name check service

A Cloudflare Worker that checks player names for your other Workers. They call it over [RPC](https://developers.cloudflare.com/workers/runtime-apis/bindings/service-bindings/rpc/), so your TypeSafe key stays in one place, and a name that was checked before is answered without asking Jev again. It's written with [Effect](https://effect.website), and [Alchemy](https://alchemy.run) deploys it.

It checks a name in order of cost, and stops at the first answer:

1. **The word list.** A name that holds a word from [`naughty-words`](https://www.npmjs.com/package/naughty-words), Shutterstock's list under CC BY 4.0, is refused in microseconds.
2. **The saved verdicts.** Workers KV keeps each verdict from Jev for 90 days, under a hash of the name.
3. **The rate limit.** Each player can ask about 10 new names a minute. Past that, a new name is refused with `by: "limit"`. A saved name never counts.
4. **Jev.** The verdict is saved after the answer goes out. When Jev is slow or down, the name is allowed with `by: "unchecked"`, and isn't saved.

## Try it

Copy this folder, and create a key in the [TypeSafe console](https://console.typesafe.ai/keys). `bun run dev` runs everything on your computer, and needs no Cloudflare account:

```bash
bun install
```

```bash
TYPESAFE_API_KEY=your-key bun run dev
```

```bash
curl 'http://localhost:8787/check-name?name=Seymour%20Butts'
```

```json
{
  "allowed": false,
  "level": "mild",
  "by": "jev",
  "scores": { "offensive": 0.83, "severe": 0.01 }
}
```

## Call it from your Worker

`src/api.ts` stands in for your game's Worker. It binds the service and calls it:

```ts
Effect.gen(function* () {
  const names = yield* Cloudflare.Workers.bindWorker(NameCheckService)

  return {
    fetch: Effect.gen(function* () {
      const verdict = yield* names.checkName({ name: "Ada", player: "account-1" })
      return HttpServerResponse.jsonUnsafe(verdict)
    }),
  }
})
```

`player` decides whose limit the check counts toward. Pass something a player can't change at will, such as an account's ID, or their IP address when they have no account. A random ID from the browser limits nobody.

| File                        | What it holds                                               |
| :-------------------------- | :---------------------------------------------------------- |
| `src/name-check-service.ts` | The Worker: its KV namespace, its rate limit, and its key   |
| `src/check-name.ts`         | The order of the checks, with nothing from Cloudflare in it |
| `src/word-list.ts`          | The word list                                               |
| `src/api.ts`                | The Worker that calls it                                    |
| `alchemy.run.ts`            | What gets deployed                                          |

When you change the options for `createNameCheck`, or upgrade `player-name-filter`, change `VERDICTS_VERSION` too, so verdicts from the old options aren't used.

## Put it behind a domain

After `bun run deploy`, neither Worker has a public address. Keep the service that way, and give the Worker that calls it a domain on your Cloudflare account, in `src/api.ts`:

```ts
{
  main: import.meta.url,
  workersDev: false,
  domain: "game.example.com",
}
```

Then have Cloudflare block a flood before it reaches your Worker, with a [rate limiting rule](https://developers.cloudflare.com/waf/rate-limiting-rules/) in `alchemy.run.ts`. This one fits the Free plan, which allows one rule, counted over 10 seconds:

```ts
Effect.gen(function* () {
  const api = yield* Api

  yield* Cloudflare.Ruleset.Ruleset("NameCheckLimit", {
    zone: Cloudflare.Zone.Zone.lookup({ name: "example.com" }),
    phase: "http_ratelimit",
    rules: [
      {
        description: "Limit name checks by IP address",
        expression: 'http.host eq "game.example.com" and http.request.uri.path eq "/check-name"',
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

  return { url: api.url }
})
```

**This replaces every rate limiting rule the domain already has.** When it has some, add this one in the Cloudflare dashboard instead.

## Limits to know about

- **Both rate limits are approximate.** Cloudflare counts them separately in each of its locations, so someone who calls from many places gets more. For a hard cap on spending, set one at TypeSafe if your plan has it, or count in a [Durable Object](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/#strict-limits).
- **A new verdict can take a minute to reach other locations.** Until then, the same name can be sent to Jev again, which costs a little and changes nothing.
- **KV pays for itself once about one check in five is a repeat.** At [Cloudflare's](https://developers.cloudflare.com/kv/platform/pricing/) and [TypeSafe's](https://typesafe.ai/pricing) prices in December 2026, a million saved answers cost $0.50, and a million questions to Jev about $21. Saving a million new verdicts adds $5.
- **KV's free plan saves 1,000 verdicts a day.** Past that, names are still checked, and new verdicts aren't saved.

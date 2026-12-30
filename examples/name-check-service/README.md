# Name check service

A Cloudflare Worker that checks player names for your other Workers. They call it over [RPC](https://developers.cloudflare.com/workers/runtime-apis/bindings/service-bindings/rpc/), so your TypeSafe key stays in one place, and a name that was checked before is answered without asking Jev again. It's written with [Effect](https://effect.website), and [Alchemy](https://alchemy.run) deploys it.

Cloudflare stops a flood before it reaches the Worker, with [a rate limit on your domain](#put-it-on-your-domain) for each IP address. Past that, the service checks a name in order of cost, and stops at the first answer:

1. **The word list.** A name that holds a word from [`naughty-words`](https://www.npmjs.com/package/naughty-words), Shutterstock's list under CC BY 4.0, is refused in microseconds.
2. **The saved verdicts.** Workers KV keeps each verdict from Jev for 90 days, under a hash of the name.
3. **Jev.** The verdict is saved after the answer goes out. When Jev is slow or down, the name is allowed with `by: "unchecked"`, and isn't saved.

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
      const verdict = yield* names.checkName({ name: "Ada" })
      return HttpServerResponse.jsonUnsafe(verdict)
    }),
  }
})
```

| File                        | What it holds                                               |
| :-------------------------- | :---------------------------------------------------------- |
| `src/name-check-service.ts` | The Worker: its KV namespace and its key                    |
| `src/check-name.ts`         | The order of the checks, with nothing from Cloudflare in it |
| `src/word-list.ts`          | The word list                                               |
| `src/network-limit.ts`      | The rate limit on your domain                               |
| `src/domain.ts`             | The address it answers on, from `DOMAIN`                    |
| `src/api.ts`                | The Worker that calls it                                    |
| `alchemy.run.ts`            | What gets deployed                                          |

When you change the options for `createNameCheck`, or upgrade `player-name-filter`, change `VERDICTS_VERSION` too, so verdicts from the old options aren't used.

## Put it on your domain

Neither Worker has a public address until you name a domain that's on your Cloudflare account:

```bash
TYPESAFE_API_KEY=your-key DOMAIN=example.com bun run deploy
```

**This replaces every rate limiting rule the domain already has.** When it has some, take `networkLimit` out of `alchemy.run.ts` and add its rule in the Cloudflare dashboard.

The deploy puts `src/api.ts` on `names.example.com`, and adds a [rate limiting rule](https://developers.cloudflare.com/waf/rate-limiting-rules/) to the domain, in `src/network-limit.ts`. An IP address that sends more than 20 checks in 10 seconds is blocked for 10 seconds, and none of its blocked requests run a Worker or cost anything at TypeSafe. The rule fits Cloudflare's Free plan, which allows one, over 10 seconds.

Nothing limits checks inside the Workers, so this rule is the only limit. When you call the service from a Worker of your own, put the same rule on that Worker's domain, for the path that checks names.

A `workers.dev` address can't have a rate limiting rule, so both Workers leave theirs off.

## Limits to know about

- **The rate limit stops floods, not patience.** Someone who stays just under it can send about 2 names a second all day, which costs up to about $3.60 at TypeSafe. For a hard cap on spending, set one at TypeSafe if your plan has it.
- **People behind one address share a limit.** An office is one address, and so are an AI app's servers when they call your MCP server. Raise `requestsPerPeriod` if they run into it.
- **A new verdict can take a minute to reach other locations.** Until then, the same name can be sent to Jev again, which costs a little and changes nothing.
- **KV pays for itself once about one check in five is a repeat.** At [Cloudflare's](https://developers.cloudflare.com/kv/platform/pricing/) and [TypeSafe's](https://typesafe.ai/pricing) prices in December 2026, a million saved answers cost $0.50, and a million questions to Jev about $21. Saving a million new verdicts adds $5.
- **KV's free plan saves 1,000 verdicts a day.** Past that, names are still checked, and new verdicts aren't saved.

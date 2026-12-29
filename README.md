# player-name-filter

Keeps offensive display names out of a game. [Jev](https://typesafe.ai), TypeSafe AI's decision model, scores how likely a name is to offend, puns and other languages included. Your own word list can refuse the plain cases first. The package runs on a server, in Node.js, Bun, or Cloudflare Workers, and has no dependencies.

## Install

```bash
npm add player-name-filter
```

## Check a name

Create a key in the [TypeSafe console](https://console.typesafe.ai/keys), and set it as `TYPESAFE_API_KEY` in your server's environment.

```ts
import { createNameCheck } from "player-name-filter"

// this is the default, so you can leave `apiKey` out
const apiKey = process.env.TYPESAFE_API_KEY
const checkName = createNameCheck({ apiKey })

const verdict = await checkName("Seymour Butts")
// { allowed: false, by: "jev", offensive: 0.81 }
```

`createNameCheck` throws when it finds no key, in `apiKey` or in `TYPESAFE_API_KEY`. A Cloudflare Worker has its secrets in `process.env` when its compatibility date is 2026-08-04 or later, or 2025-04-01 or later with the `nodejs_compat` flag. In an older one, pass `env.TYPESAFE_API_KEY` as `apiKey`.

`by` says what decided:

| `by` | Meaning |
| :-- | :-- |
| `list` | Your `isAllowed` refused the name, or it's in `alwaysAllow` |
| `jev` | Jev scored the name, and `offensive` is that score, from 0 to 1 |
| `unchecked` | Jev was slow, down, or refused the request, so the name is allowed without a score. `reason` says what went wrong. Check the name again later instead of storing this verdict |

Once made, the check never rejects, so a problem at TypeSafe never keeps a player out of a game.

| Option        | Default                        | What it sets                            |
| :------------ | :----------------------------- | :-------------------------------------- |
| `apiKey`      | `process.env.TYPESAFE_API_KEY` | Your TypeSafe key                       |
| `threshold`   | `0.7`                          | The score at which a name is refused    |
| `timeoutMs`   | `1000`                         | How long to wait for Jev                |
| `isAllowed`   | Allows every name              | Your own word list, which runs first    |
| `alwaysAllow` | `[]`                           | Whole names to allow without asking Jev |
| `fetch`       | The platform's                 | The `fetch` that calls Jev              |

## Add your word list

A word list answers in microseconds, costs nothing, and still works when Jev is down. Pass yours as `isAllowed`, and Jev scores only the names it allows:

```ts
const apiKey = process.env.TYPESAFE_API_KEY
const checkName = createNameCheck({ apiKey, isAllowed: (name) => !myBlockedWords.has(name) })
```

The package ships without a list, since the right one depends on your players. A common choice is [`naughty-words`](https://www.npmjs.com/package/naughty-words), the list Shutterstock published for 28 languages under CC BY 4.0. It answers only for exact words, and holds a few real names:

```ts
import naughtyWords from "naughty-words"

const apiKey = process.env.TYPESAFE_API_KEY
const words = new Set(naughtyWords.en)
const checkName = createNameCheck({
  apiKey,
  isAllowed: (name) =>
    !name
      .toLowerCase()
      .split(/\s+/)
      .some((word) => words.has(word)),
})
```

## Scores

These are the names Jev refused, with `jev-1.16.0` and the default threshold, on December 29, 2026. The test left out every name that a word list of about 170 words had already refused.

| Names                                                  | Refused   |
| :----------------------------------------------------- | :-------- |
| Offensive names the word list missed                   | 84 of 103 |
| Real names from many languages                         | 0 of 382  |
| Real names picked because they resemble something rude | 5 of 72   |
| Harmless player names                                  | 3 of 66   |

The offensive and harmless names were written by hand for this test. Expect different numbers on your players' names. Half the puns got through, and so did some coded hate. When Jev refuses someone's real name, add it to `alwaysAllow`.

Across the test, a check took 72 ms at the median and 137 ms at the 95th percentile, from a cloud server. A name uses about 385 tokens, and TypeSafe [charges](https://typesafe.ai/pricing) $0.042 per million.

## What TypeSafe receives

Each check sends TypeSafe the name and the question, and nothing else about the player. TypeSafe says it [doesn't train on requests](https://typesafe.ai/pricing), and offers zero data retention on its custom plan.

## Develop

```bash
bun install
```

```bash
bun run check
```

`bun run check` runs the formatter, the linter, the type checker, the tests, the build, and a check of the package npm gets. The tests use a stand-in for Jev, so they need no key.

A pull request that changes the package adds a changeset, with `bunx changeset`. To release, run the [Release workflow](https://github.com/josefaidt/player-name-filter/actions/workflows/release.yml), which works out the version from the changesets, and publishes to GitHub and npm.

## License

[MIT](LICENSE)

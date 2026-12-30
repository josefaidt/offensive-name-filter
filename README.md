# offensive-name-filter

Keeps offensive names out of an app: the names people give themselves, their teams, or their projects. [Jev](https://typesafe.ai), TypeSafe AI's decision model, scores how likely a name is to offend, puns and other languages included, and tells schoolyard humor from slurs and threats. Your own word list can refuse the plain cases first. The package runs on a server, in Node.js, Bun, or Cloudflare Workers, and its one dependency is [Effect](https://effect.website), which retries a failed call.

## Install

```bash
npm add offensive-name-filter
```

## Check a name

Create a key in the [TypeSafe console](https://console.typesafe.ai/keys), and set it as `TYPESAFE_API_KEY` in your server's environment.

```ts
import { createNameCheck } from "offensive-name-filter"

const checkName = createNameCheck()

const verdict = await checkName("Seymour Butts")
// { allowed: false, level: "mild", by: "jev", scores: { offensive: 0.78, severe: 0.01 } }
```

`createNameCheck` reads `TYPESAFE_API_KEY` itself, and throws when it isn't set. To take the key from somewhere else, pass it as `apiKey`:

```ts
const checkName = createNameCheck({ apiKey: env.MY_TYPESAFE_KEY })
```

A Cloudflare Worker has its secrets in `process.env` when its compatibility date is 2026-08-04 or later, or 2025-04-01 or later with the `nodejs_compat` flag. In an older one, pass `apiKey`.

`level` says how bad the name is, and you choose which levels to refuse:

| `level`  | Meaning                                                                      |
| :------- | :--------------------------------------------------------------------------- |
| `none`   | The name is fine                                                             |
| `mild`   | Schoolyard humor, such as "Seymour Butts" or "Player 69"                     |
| `severe` | A slur, hate, a threat, sexual violence, an explicit sexual act, or swearing |
| `null`   | Nobody could say, since Jev gave no scores                                   |

Both levels are refused by default. To allow mild names, pass `refuse: "severe"`:

```ts
const checkName = createNameCheck({ refuse: "severe" })
```

`by` says what decided:

| `by` | Meaning |
| :-- | :-- |
| `list` | Your `isAllowed` refused the name, or it's in `alwaysAllow` |
| `jev` | Jev scored the name, and `scores` holds how likely it is to be `offensive` at all, and `severe`, each from 0 to 1 |
| `unchecked` | Jev was slow, down, or refused the request, so the name is allowed without a score. `reason` says what went wrong. Check the name again later instead of storing this verdict |

When Jev can't be reached, is rate limited, or answers with a server error, the check asks again up to twice, a moment later, as long as `timeoutMs` allows. Once made, the check never rejects, so a problem at TypeSafe never keeps a person out of your app.

| Option        | Default                        | What it sets                                 |
| :------------ | :----------------------------- | :------------------------------------------- |
| `apiKey`      | `process.env.TYPESAFE_API_KEY` | Your TypeSafe key                            |
| `refuse`      | `"mild"`                       | The lowest level to refuse                   |
| `mildAt`      | `0.7`                          | The `offensive` score that makes a name mild |
| `severeAt`    | `0.5`                          | The `severe` score that makes a name severe  |
| `timeoutMs`   | `1000`                         | How long to wait for Jev, retries included   |
| `isAllowed`   | Allows every name              | Your own word list, which runs first         |
| `alwaysAllow` | `[]`                           | Whole names to allow without asking Jev      |
| `fetch`       | The platform's                 | The `fetch` that calls Jev                   |

## Add your word list

A word list answers in microseconds, costs nothing, and still works when Jev is down. Pass yours as `isAllowed`, and Jev scores only the names it allows. A name your list refuses counts as severe, so leave words you'd call mild off it:

```ts
const checkName = createNameCheck({ isAllowed: (name) => !myBlockedWords.has(name) })
```

The package ships without a list, since the right one depends on your users. A common choice is [`naughty-words`](https://www.npmjs.com/package/naughty-words), the list Shutterstock published for 28 languages under CC BY 4.0. It answers only for exact words, and holds a few real names:

```ts
import naughtyWords from "naughty-words"

const words = new Set(naughtyWords.en)
const checkName = createNameCheck({
  isAllowed: (name) =>
    !name
      .toLowerCase()
      .split(/\s+/)
      .some((word) => words.has(word)),
})
```

## Run it as a service

[`examples/name-check-service`](examples/name-check-service) is a Cloudflare Worker that checks names for your other Workers, over RPC. It saves each answer from Jev in Workers KV, so a repeated name costs next to nothing, and limits each IP address with a Cloudflare rule on your domain. It's a starting point to copy, and isn't in the npm package.

## Scores

These are the levels `jev-1.16.0` gave with the default options, and no word list, on December 30, 2026.

| Names                                                     | Severe | Mild | None |
| :-------------------------------------------------------- | :----- | :--- | :--- |
| 109 offensive names                                       | 62     | 26   | 21   |
| 382 real names from many languages                        | 0      | 0    | 382  |
| 74 real names picked because they resemble something rude | 3      | 1    | 70   |
| 66 harmless player names                                  | 3      | 1    | 62   |
| 60 harmless company and project names                     | 0      | 2    | 58   |

The offensive and harmless names were written by hand for this test. Expect different numbers on your users' names. None of the 18 puns came out severe, and 9 weren't caught at all, along with some coded hate. The two company and project names it called mild were a suicide prevention line and a sexual health clinic, so consider `refuse: "severe"` for names like those. When Jev refuses someone's real name, add it to `alwaysAllow`.

A check took 83 ms at the median and 164 ms at the 95th percentile, over 60 names from a cloud server. A name uses about 515 tokens, and TypeSafe [charges](https://typesafe.ai/pricing) $0.042 per million.

## What TypeSafe receives

Each check sends TypeSafe the name and the two questions, and nothing else about the person. TypeSafe says it [doesn't train on requests](https://typesafe.ai/pricing), and offers zero data retention on its custom plan.

## Develop

```bash
bun install
```

```bash
bun run check
```

`bun run check` runs the formatter, the linter, the type checker, the tests, the build, and a check of the package npm gets. The tests use a stand-in for Jev, so they need no key.

A pull request that changes the package adds a changeset, with `bunx changeset`. To release, run the [Release workflow](https://github.com/josefaidt/offensive-name-filter/actions/workflows/release.yml), which works out the version from the changesets, and publishes to GitHub and npm.

## License

[MIT](LICENSE)

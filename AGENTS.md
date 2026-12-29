# AGENTS.md

`README.md` says what the package does and how to work on it. Run `bun run check` before you finish.

- This repository is public. Never commit offensive words or names to it, in code, tests, or docs. An app passes its own list in through `isAllowed`.
- When you change the question or the model in `src/jev.ts`, the README's scores no longer hold. Score a set of names again, and update them.
- Commit messages and pull request titles follow Conventional Commits.
- A pull request that changes `src/` or `package.json` adds a changeset. Versions stay below 1.0, so a breaking change is `minor`. Never set the version by hand, since the `Release` workflow does.

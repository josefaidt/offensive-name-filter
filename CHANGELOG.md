# offensive-name-filter

## 0.3.0

### Minor Changes

- [#9](https://github.com/josefaidt/offensive-name-filter/pull/9) [`72542be`](https://github.com/josefaidt/offensive-name-filter/commit/72542be91c930ab2d8d86a88dcb4dc6188c1667b) Thanks [@josefaidt](https://github.com/josefaidt)! - Rename the package from `player-name-filter`, and ask Jev about names in any app, such as company and project names, rather than names in a game. Scores can differ slightly from 0.2.0.

## 0.2.0

### Minor Changes

- [#8](https://github.com/josefaidt/player-name-filter/pull/8) [`008c3fe`](https://github.com/josefaidt/player-name-filter/commit/008c3fe6e63b8a591881ac057a55b67f21d26322) Thanks [@josefaidt](https://github.com/josefaidt)! - Ask Jev again, up to twice, when it can't be reached, is rate limited, or answers with a server error. `timeoutMs` covers every try. The package now depends on Effect 4.

## 0.1.0

### Minor Changes

- [#1](https://github.com/josefaidt/player-name-filter/pull/1) [`92851ee`](https://github.com/josefaidt/player-name-filter/commit/92851eef5c34edb48fe7e7eafed0a4f5ad268b6c) Thanks [@josefaidt](https://github.com/josefaidt)! - Check a player's name with Jev, after an optional word list of your own.

- [#4](https://github.com/josefaidt/player-name-filter/pull/4) [`7b66070`](https://github.com/josefaidt/player-name-filter/commit/7b66070149e8bacbe5783783c5f9538ee0df8c21) Thanks [@josefaidt](https://github.com/josefaidt)! - Read the TypeSafe key from `TYPESAFE_API_KEY` when `apiKey` is left out.

- [#5](https://github.com/josefaidt/player-name-filter/pull/5) [`8e84f13`](https://github.com/josefaidt/player-name-filter/commit/8e84f13ec7f25c507cf49f4ab77a9493c81b0d2b) Thanks [@josefaidt](https://github.com/josefaidt)! - Say how bad a name is, `mild` or `severe`, and let `refuse` choose which to refuse.

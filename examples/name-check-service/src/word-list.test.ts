import naughtyWords from "naughty-words/en.json" with { type: "json" }
import { expect, it } from "vitest"
import { isAllowed } from "./word-list"

it("refuses a name that holds a listed word, in any case", () => {
  // taken from the package, so this file holds none
  const word = naughtyWords.find((entry) => /^[a-z]+$/.test(entry)) ?? ""
  expect(word).not.toBe("")
  expect(isAllowed(`Captain ${word.toUpperCase()}`)).toBe(false)
})

it("allows a name that holds none", () => {
  expect(isAllowed("Captain Ada")).toBe(true)
})

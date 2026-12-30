import type { SavedVerdict } from "./check-name"
import type { NameVerdict } from "offensive-name-filter"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import { makeCheckName } from "./check-name"

const FINE: SavedVerdict = {
  allowed: true,
  level: "none",
  by: "jev",
  scores: { offensive: 0.1, severe: 0 },
}

// a check with everything it needs in memory
function service({ verdict = FINE }: { verdict?: NameVerdict } = {}) {
  const asked: string[] = []
  const verdicts = new Map<string, SavedVerdict>()

  const checkName = makeCheckName({
    isAllowed: (name) => name !== "Darn",
    saved: (name) => Effect.sync(() => verdicts.get(name) ?? null),
    save: (name, saved) => Effect.sync(() => void verdicts.set(name, saved)),
    askJev: async (name) => {
      asked.push(name)
      return verdict
    },
  })

  return {
    asked,
    check: (name: string) => Effect.runPromise(checkName({ name })),
  }
}

describe("checkName", () => {
  it("refuses a name on the word list without asking Jev", async () => {
    const { asked, check } = service()
    expect(await check("Darn")).toEqual({ allowed: false, level: "severe", by: "list" })
    expect(asked).toEqual([])
  })

  it("asks Jev about a name once", async () => {
    const { asked, check } = service()
    expect(await check("Grace")).toEqual(FINE)
    expect(await check("Grace")).toEqual(FINE)
    expect(asked).toEqual(["Grace"])
  })

  it("asks again about a name Jev gave no score", async () => {
    const verdict = { allowed: true, level: null, by: "unchecked", reason: "slow" } as const
    const { asked, check } = service({ verdict })
    expect(await check("Grace")).toEqual(verdict)
    await check("Grace")
    expect(asked).toEqual(["Grace", "Grace"])
  })
})

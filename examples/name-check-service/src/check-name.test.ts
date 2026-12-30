import type { SavedVerdict } from "./check-name"
import type { NameVerdict } from "player-name-filter"
import { Effect } from "effect"
import { describe, expect, it } from "vitest"
import { makeCheckName } from "./check-name"

const FINE: SavedVerdict = {
  allowed: true,
  level: "none",
  by: "jev",
  scores: { offensive: 0.1, severe: 0 },
}

// a check with everything it needs in memory, which allows each player `limit` questions to Jev
function service({ verdict = FINE, limit = 10 }: { verdict?: NameVerdict; limit?: number } = {}) {
  const asked: string[] = []
  const verdicts = new Map<string, SavedVerdict>()
  const counts = new Map<string, number>()

  const checkName = makeCheckName({
    isAllowed: (name) => name !== "Darn",
    saved: (name) => Effect.sync(() => verdicts.get(name) ?? null),
    save: (name, saved) => Effect.sync(() => void verdicts.set(name, saved)),
    underLimit: (player) =>
      Effect.sync(() => {
        const count = (counts.get(player) ?? 0) + 1
        counts.set(player, count)
        return count <= limit
      }),
    askJev: async (name) => {
      asked.push(name)
      return verdict
    },
  })

  return {
    asked,
    check: (name: string, player = "ada") => Effect.runPromise(checkName({ name, player })),
  }
}

describe("checkName", () => {
  it("refuses a name on the word list without asking Jev or counting it", async () => {
    const { asked, check } = service({ limit: 1 })
    expect(await check("Darn")).toEqual({ allowed: false, level: "severe", by: "list" })
    expect(asked).toEqual([])
    expect(await check("Grace")).toEqual(FINE)
  })

  it("asks Jev about a name once, whoever asks", async () => {
    const { asked, check } = service()
    expect(await check("Grace", "ada")).toEqual(FINE)
    expect(await check("Grace", "alan")).toEqual(FINE)
    expect(asked).toEqual(["Grace"])
  })

  it("asks again about a name Jev gave no score", async () => {
    const verdict = { allowed: true, level: null, by: "unchecked", reason: "slow" } as const
    const { asked, check } = service({ verdict })
    expect(await check("Grace")).toEqual(verdict)
    await check("Grace")
    expect(asked).toEqual(["Grace", "Grace"])
  })

  it("refuses a new name from a player over the limit, and still answers a saved one", async () => {
    const { asked, check } = service({ limit: 1 })
    await check("Grace")
    expect(await check("Edsger")).toEqual({ allowed: false, level: null, by: "limit" })
    expect(await check("Grace")).toEqual(FINE)
    expect(asked).toEqual(["Grace"])
  })

  it("counts each player on their own", async () => {
    const { check } = service({ limit: 1 })
    await check("Grace", "ada")
    expect(await check("Edsger", "alan")).toEqual(FINE)
  })
})

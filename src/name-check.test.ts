import type { Fetch } from "./name-check"
import { afterEach, describe, expect, it, vi } from "vitest"
import { createNameCheck } from "./name-check"

// stands in for Jev, which needs a key, and keeps what it was asked
function jev(answer: () => Response | Promise<Response>) {
  const asked: { url: string; init: RequestInit }[] = []
  const fetch: Fetch = async (url, init) => {
    asked.push({ url, init })
    return answer()
  }
  return { asked, fetch }
}

const scoring = (offensive: unknown, severe: unknown = 0) =>
  jev(() =>
    Response.json({
      answers: {
        offensive: { type: "noul", noul: offensive },
        severe: { type: "noul", noul: severe },
      },
    }),
  )

// answers only when the check gives up
const untilAborted: Fetch = (_url, init) =>
  new Promise((_resolve, reject) => {
    init.signal?.addEventListener("abort", () => reject(new Error("gave up")))
  })

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe("createNameCheck", () => {
  it("refuses a name the app's word list refuses without asking Jev", async () => {
    const { asked, fetch } = scoring(0)
    expect(
      await createNameCheck({ apiKey: "k", isAllowed: (name) => name !== "Darn", fetch })("Darn"),
    ).toEqual({
      allowed: false,
      level: "severe",
      by: "list",
    })
    expect(asked).toEqual([])
  })

  it("sends Jev the name and the key, and nothing else about the player", async () => {
    const { asked, fetch } = scoring(0.1)
    await createNameCheck({ apiKey: "k", fetch })("Ada")
    expect(asked).toHaveLength(1)
    expect(asked[0]?.url).toBe("https://api.typesafe.ai/v1/systemone")
    expect(new Headers(asked[0]?.init.headers).get("authorization")).toBe("Bearer k")
    expect(JSON.parse(String(asked[0]?.init.body))).toMatchObject({ state: { displayName: "Ada" } })
  })

  it("takes the key from TYPESAFE_API_KEY, unless it's passed one", async () => {
    vi.stubEnv("TYPESAFE_API_KEY", "from-env")
    const { asked, fetch } = scoring(0.1)
    await createNameCheck({ fetch })("Ada")
    await createNameCheck({ apiKey: "passed", fetch })("Ada")
    expect(asked.map(({ init }) => new Headers(init.headers).get("authorization"))).toEqual([
      "Bearer from-env",
      "Bearer passed",
    ])
  })

  it.each([undefined, ""])("throws when the key is %j and the environment has none", (apiKey) => {
    vi.stubEnv("TYPESAFE_API_KEY", undefined)
    expect(() => createNameCheck({ apiKey })).toThrow("Set TYPESAFE_API_KEY")
  })

  it("takes a passed key where there's no process, and asks for one otherwise", () => {
    vi.stubGlobal("process", undefined)
    expect(() => createNameCheck()).toThrow("Set TYPESAFE_API_KEY")
    expect(createNameCheck({ apiKey: "k" })).toBeTypeOf("function")
  })

  it.each([
    { offensive: 0.69, severe: 0.49, level: "none" },
    { offensive: 0.7, severe: 0.49, level: "mild" },
    { offensive: 0.7, severe: 0.5, level: "severe" },
    { offensive: 0.2, severe: 0.5, level: "severe" },
  ])("calls $offensive offensive and $severe severe $level", async ({ level, ...scores }) => {
    const { fetch } = scoring(scores.offensive, scores.severe)
    expect(await createNameCheck({ apiKey: "k", fetch })("Seymour Butts")).toEqual({
      allowed: level === "none",
      level,
      by: "jev",
      scores,
    })
  })

  it("allows a mild name and refuses a severe one when told to refuse only severe ones", async () => {
    const options = { apiKey: "k", refuse: "severe" } as const
    const mild = await createNameCheck({ ...options, fetch: scoring(0.9, 0.1).fetch })("Ada")
    const severe = await createNameCheck({ ...options, fetch: scoring(0.9, 0.9).fetch })("Ada")
    expect(mild).toMatchObject({ allowed: true, level: "mild" })
    expect(severe).toMatchObject({ allowed: false, level: "severe" })
  })

  it("takes cutoffs of its own", async () => {
    const options = { apiKey: "k", mildAt: 0.4, severeAt: 0.9 }
    const mild = await createNameCheck({ ...options, fetch: scoring(0.4, 0.8).fetch })("Ada")
    const severe = await createNameCheck({ ...options, fetch: scoring(0.4, 0.9).fetch })("Ada")
    expect(mild.level).toBe("mild")
    expect(severe.level).toBe("severe")
  })

  it("allows an always-allowed name in any case without asking Jev", async () => {
    const { asked, fetch } = scoring(1)
    const check = createNameCheck({ apiKey: "k", alwaysAllow: ["Randy"], fetch })
    for (const name of ["Randy", "randy", " RANDY "]) {
      expect(await check(name)).toEqual({ allowed: true, level: "none", by: "list" })
    }
    expect(asked).toEqual([])
  })

  it("refuses an always-allowed name that the app's word list refuses", async () => {
    const { fetch } = scoring(0)
    const options = { apiKey: "k", alwaysAllow: ["Randy"], isAllowed: () => false, fetch }
    expect((await createNameCheck(options)("Randy")).allowed).toBe(false)
  })

  it("asks Jev about a longer name that holds an always-allowed one", async () => {
    const check = createNameCheck({
      apiKey: "k",
      alwaysAllow: ["Randy"],
      fetch: scoring(1).fetch,
    })
    expect((await check("Randy Rascal")).allowed).toBe(false)
  })

  it("allows the name unscored when Jev refuses the request", async () => {
    const { fetch } = jev(() => new Response("slow down", { status: 429 }))
    expect(await createNameCheck({ apiKey: "k", fetch })("Ada")).toEqual({
      allowed: true,
      level: null,
      by: "unchecked",
      reason: "Jev answered 429",
    })
  })

  it("allows the name unscored when Jev can't be reached", async () => {
    const { fetch } = jev(() => Promise.reject(new Error("no network")))
    expect(await createNameCheck({ apiKey: "k", fetch })("Ada")).toMatchObject({
      allowed: true,
      by: "unchecked",
      reason: "Error: no network",
    })
  })

  it.each([undefined, "0.9", 7, null])("does not trust %s as a score", async (noul) => {
    const check = createNameCheck({ apiKey: "k", fetch: scoring(noul).fetch })
    expect((await check("Ada")).by).toBe("unchecked")
  })

  it("does not trust an answer that's missing a score", async () => {
    const { fetch } = jev(() => Response.json({ answers: { offensive: { noul: 0.1 } } }))
    expect((await createNameCheck({ apiKey: "k", fetch })("Ada")).by).toBe("unchecked")
  })

  it("does not trust an answer that isn't JSON", async () => {
    const { fetch } = jev(() => new Response("<html>"))
    expect((await createNameCheck({ apiKey: "k", fetch })("Ada")).by).toBe("unchecked")
  })

  it("stops waiting for Jev after the timeout", async () => {
    const verdict = await createNameCheck({ apiKey: "k", timeoutMs: 1, fetch: untilAborted })("Ada")
    expect(verdict).toMatchObject({ allowed: true, by: "unchecked", reason: "Error: gave up" })
  })
})

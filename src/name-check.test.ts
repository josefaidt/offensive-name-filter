import type { Fetch } from "./jev"
import { afterEach, describe, expect, it, vi } from "vitest"
import { createNameCheck } from "./name-check"

// stands in for Jev, which needs a key, and keeps what it was asked
function jev(respond: () => Response | Promise<Response>) {
  const asked: { url: string; init: RequestInit }[] = []
  const fetch: Fetch = async (url, init) => {
    asked.push({ url, init })
    return respond()
  }
  return { asked, fetch }
}

const answer = (offensive: unknown, severe: unknown = 0) =>
  Response.json({
    answers: {
      offensive: { type: "noul", noul: offensive },
      severe: { type: "noul", noul: severe },
    },
  })

const scoring = (offensive: unknown, severe: unknown = 0) => jev(() => answer(offensive, severe))

// fails with each of `failures` in turn, then scores the name as fine
const failing = (...failures: (() => Response | Promise<Response>)[]) =>
  jev(() => failures.shift()?.() ?? answer(0.1))

const answering = (status: number) => () => new Response("no", { status })

// runs a check through the waits between its tries, on a clock that never really waits
async function skippingWaits<T>(check: () => Promise<T>): Promise<T> {
  vi.useFakeTimers()
  const verdict = check()
  await vi.runAllTimersAsync()
  return verdict
}

afterEach(() => {
  vi.useRealTimers()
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

  it("sends Jev the name and the key, and nothing else about the person", async () => {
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

  it.each([
    ["is rate limited", answering(429)],
    ["is down", answering(503)],
    ["can't be reached", () => Promise.reject(new Error("no network"))],
  ])("asks again when Jev %s", async (_failure, fail) => {
    const { asked, fetch } = failing(fail, fail)
    const verdict = await skippingWaits(() => createNameCheck({ apiKey: "k", fetch })("Ada"))
    expect(verdict).toMatchObject({ level: "none", by: "jev" })
    expect(asked).toHaveLength(3)
  })

  it("allows the name unscored after three failures", async () => {
    const { asked, fetch } = jev(() => Promise.reject(new Error("no network")))
    const verdict = await skippingWaits(() => createNameCheck({ apiKey: "k", fetch })("Ada"))
    expect(verdict).toEqual({
      allowed: true,
      level: null,
      by: "unchecked",
      reason: "Error: no network",
    })
    expect(asked).toHaveLength(3)
  })

  it.each([400, 401, 402])("doesn't ask again when Jev answers %i", async (status) => {
    const { asked, fetch } = failing(answering(status))
    const verdict = await skippingWaits(() => createNameCheck({ apiKey: "k", fetch })("Ada"))
    expect(verdict).toMatchObject({ by: "unchecked", reason: `Jev answered ${status}` })
    expect(asked).toHaveLength(1)
  })

  it("counts the waits between tries toward the timeout", async () => {
    const { asked, fetch } = jev(answering(503))
    const verdict = await skippingWaits(() =>
      createNameCheck({ apiKey: "k", timeoutMs: 50, fetch })("Ada"),
    )
    expect(verdict).toMatchObject({ by: "unchecked", reason: "Jev took longer than 50 ms" })
    expect(asked).toHaveLength(1)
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

  it("stops waiting for Jev after the timeout, and cancels the request", async () => {
    const { asked, fetch } = jev(() => new Promise(() => {}))
    const verdict = await skippingWaits(() => createNameCheck({ apiKey: "k", fetch })("Ada"))
    expect(verdict).toMatchObject({ allowed: true, reason: "Jev took longer than 1000 ms" })
    expect(asked[0]?.init.signal?.aborted).toBe(true)
  })
})

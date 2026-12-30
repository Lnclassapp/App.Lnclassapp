import { beforeEach, describe, expect, it, vi } from "vitest"
import { journalDb, phone as phoneDb } from "../../src/lib/db.ts"
import { type Launch, readLaunches, recordLaunch } from "../../src/measures/launches.ts"
import { buildReport, compareNow, hasHandle, pickPack } from "../../src/measures/report.ts"
import { handInTen } from "../../src/measures/ten-copies.ts"
import { copiesVerdict } from "../../src/measures/verdict.ts"
import { AWA, blankPhone, fakeServer, openApp, packOf } from "../support.ts"

beforeEach(async () => {
  await blankPhone()
  vi.spyOn(console, "warn").mockImplementation(() => undefined)
})

async function signedIn() {
  const server = fakeServer()
  const { runtime } = openApp(server)
  await runtime.start()
  await runtime.signIn(AWA.contact, AWA.pin)
  return { server, runtime, compare: () => compareNow(runtime, AWA.public_id) }
}
const launch = (ms: number): Launch => ({ ms, offline: true, from_worker: true, at: "2026-12-28T08:00:00.000Z", standalone: true })

describe("« Rendre 10 copies »", () => {
  it("dix vraies copies, justes partout, toutes au serveur", async () => {
    const { server, runtime, compare } = await signedIn()
    const seen: number[] = []
    await handInTen(runtime, packOf(), (count) => seen.push(count), 0)
    const result = await compare()
    expect(seen).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    expect(result).toMatchObject({ kept: 10, on_server: 10, lost: [], waiting: 0 })
    expect(copiesVerdict(result)).toBe("ok")
    expect(new Set(server.copies.map((copy) => copy.percent))).toEqual(new Set([100]))
  })

  it("une copie effacée du téléphone avant l'envoi se voit", async () => {
    const { server, runtime, compare } = await signedIn()
    server.down = true
    await handInTen(runtime, packOf(), () => undefined, 0)
    const [first] = await phoneDb.entries("copies")
    await phoneDb.remove("copies", first?.[0] ?? "")
    server.down = false
    const result = await compare()
    expect(result).toMatchObject({ on_server: 9, waiting: 0, lost: [first?.[0]] })
    expect(copiesVerdict(result)).toBe("bad")
  })

  it("toute la base des copies perdue : le journal, à part, le montre", async () => {
    const { server, runtime, compare } = await signedIn()
    server.down = true
    await handInTen(runtime, packOf(), () => undefined, 0)
    await phoneDb.close()
    await new Promise((resolve) => {
      indexedDB.deleteDatabase("lnclass-trial").onsuccess = resolve
    })
    server.down = false
    expect((await compare()).lost).toHaveLength(10)
  })

  it("le journal ne mêle pas deux élèves", async () => {
    const { runtime } = await signedIn()
    await journalDb.put("entries", "x", { id: "x", student: "autre", at: "", kept: true })
    expect(await runtime.journal.list(AWA.public_id)).toEqual([])
  })
})

describe("le rapport", () => {
  it("garde les 30 derniers démarrages et en envoie 10, sans champ en trop", async () => {
    for (let ms = 1; ms <= 32; ms++) await recordLaunch(launch(ms))
    const launches = await readLaunches()
    expect(launches.map(({ ms }) => ms)).toEqual(Array.from({ length: 30 }, (_, index) => index + 3))
    const report = buildReport({
      device_id: "d",
      device: { user_agent: "", memory_gb: 3, cores: 4, screen: "", standalone: true },
      launches,
      frames: [],
      comparison: { kept: 1, on_server: 1, lost: [], duplicated: [], waiting: 0, interrupted: 4 },
    })
    expect(report.launches.map(({ ms }) => ms)).toEqual([23, 24, 25, 26, 27, 28, 29, 30, 31, 32])
    expect(Object.keys(report.launches[0] ?? {})).toEqual(["ms", "offline", "from_worker", "at"])
    expect(report.copies).toEqual({ kept: 1, on_server: 1, lost: [], duplicated: [], waiting: 0 })
  })

  it("teste la fluidité sur un exercice qui a une figure à déplacer", async () => {
    const { server, runtime } = await signedIn()
    expect([packOf(2), packOf(1)].map(hasHandle)).toEqual([false, true])
    const packs = [packOf(2), packOf(1)]
    server.pack = () => packs.shift() ?? packOf(2)
    expect(hasHandle(await pickPack(runtime))).toBe(true)
  })
})

import type { TrialReport } from "@lnclass/trial-contract"
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { judgeReport } from "../src/domain/report-verdict.ts"
import type { Db } from "../src/infrastructure/database.ts"
import { reportRepository } from "../src/infrastructure/reports.ts"
import { reportTables } from "../src/report-table.ts"
import { ORIGIN, reportOf, scratchDatabase, type TrialApp, trialApp } from "./support.ts"

describe("POST /reports", () => {
  let db: Db
  let drop: () => Promise<void>
  let trial: TrialApp
  let session: string
  beforeAll(async () => {
    ;({ db, drop } = await scratchDatabase())
  })
  afterAll(() => drop())
  beforeEach(async () => {
    await db.deleteFrom("reports").execute()
    await db.deleteFrom("attempts").execute()
    trial = trialApp(db, { trustProxy: true })
    session = await trial.signIn()
  })

  it("range le rapport sans élève ni adresse IP, et ne le rend par aucune route", async () => {
    const headers = { Origin: ORIGIN, "X-Forwarded-For": "192.0.2.77" }
    const reply = await trial.post("/reports", reportOf(), session, headers)
    expect(reply.status).toBe(204)
    const rows = await db.selectFrom("reports").selectAll().execute()
    expect(rows).toMatchObject([{ device_id: "telephone-a", report: reportOf(), received_at: trial.time.now }])
    expect(JSON.stringify([rows, trial.logs])).not.toMatch(/192\.0\.2\.77|eleve-1|0700000001/)
    expect((await trial.api("/reports", {}, session)).status).toBe(404)
  })

  it("exige une session", async () => {
    expect((await trial.post("/reports", reportOf())).status).toBe(401)
  })

  const bad: [string, unknown][] = [
    ["une clé en plus", { ...reportOf(), contact: "0700000001" }],
    ["une clé en plus dans l'appareil", { ...reportOf(), device: { ...reportOf().device, ip: "192.0.2.1" } }],
    ["un nombre négatif", reportOf({ copies: { ...reportOf().copies, kept: -1 } })],
    ["plus d'images fluides que d'images", reportOf({ frames: [{ gesture: "scroll", frames: 1, under_33ms: 2, worst_ms: 1 }] })],
    [
      "trop d'ouvertures",
      reportOf({ launches: Array.from({ length: 501 }, () => ({ ms: 1, offline: true, from_worker: true, at: "2027-01-10T07:50:00Z" })) }),
    ],
    ["un caractère de contrôle pour le terminal", { ...reportOf(), device: { ...reportOf().device, user_agent: "\u001b[2J" } }],
    ["un geste inconnu", { ...reportOf(), frames: [{ gesture: "zoom", frames: 1, under_33ms: 1, worst_ms: 1 }] }],
    ["une date illisible", { ...reportOf(), taken_at: "hier" }],
    ["un identifiant d'appareil trop long", reportOf({ device_id: "x".repeat(65) })],
    ["une liste", []],
    ["du texte illisible", "{"],
  ]
  it.each(bad)("refuse %s", async (_, body) => {
    expect((await trial.post("/reports", body, session)).status).toBe(422)
    expect(await db.selectFrom("reports").selectAll().execute()).toEqual([])
  })

  it("refuse un corps trop gros et plus de 10 rapports par minute", async () => {
    expect((await trial.post("/reports", `"${"x".repeat(256 * 1024)}"`, session)).status).toBe(413)
    const statuses: number[] = []
    for (let n = 0; n < 11; n++) statuses.push((await trial.post("/reports", reportOf(), session)).status)
    expect(statuses).toEqual([...Array(10).fill(204), 429])
  })

  it("se relit en tableau, le dernier rapport de chaque téléphone", async () => {
    const { save, all } = reportRepository(db)
    await save(reportOf({ launches: [] }), new Date("2027-01-10T08:00:00Z"))
    await save(reportOf(), new Date("2027-01-10T09:00:00Z"))
    await save(reportOf({ device_id: "telephone-b" }), new Date("2027-01-10T10:00:00Z"))
    const text = reportTables(await all())
    expect(text).toContain("Téléphone 1 : 2 Go, 8 cœurs, écran 360x800@2, app installée")
    expect(text).toContain("rapports reçus : 2")
    expect(text).toMatch(/\| Ouverture +\| 1450 ms \(10 ouvertures, dont 5 sans réseau\) +\| .+ \| réussi +\|/)
    expect(text).toContain("Téléphone 2")
  })
})

describe("critères", () => {
  const verdicts = (changes: Partial<TrialReport>) => judgeReport(reportOf(changes)).map((criterion) => criterion.verdict)
  const launches = (...times: number[]) => ({
    launches: times.map((ms) => ({ ms, offline: true, from_worker: true, at: "2027-01-10T07:50:00Z" })),
  })
  const drag = (frames: number, under_33ms: number) => ({ frames: [{ gesture: "drag" as const, frames, under_33ms, worst_ms: 40 }] })
  const copies = (changes: Partial<TrialReport["copies"]>) => ({ copies: { ...reportOf().copies, ...changes } })

  it("juge chaque critère à part", () => expect(verdicts({})).toEqual(["réussi", "réussi", "raté", "réussi"]))

  it("ouverture : la médiane, pas la moyenne, et 10 mesures au moins", () => {
    expect(verdicts(launches(...Array(6).fill(5000), ...Array(4).fill(60_000)))[0]).toBe("réussi")
    expect(verdicts(launches(...Array(5).fill(5000), ...Array(5).fill(5002)))[0]).toBe("raté")
    expect(verdicts(launches(...Array(9).fill(100)))[0]).toBe("non mesuré")
    expect(verdicts({ launches: [] })[0]).toBe("non mesuré")
  })

  it("fluidité : 90 % pile réussit, sans image ce n'est pas mesuré", () => {
    expect(verdicts(drag(100, 90)).slice(1, 3)).toEqual(["non mesuré", "réussi"])
    expect(verdicts(drag(1000, 899))[2]).toBe("raté")
  })

  it("copies : une seule perdue ou en double rate, une en attente empêche de conclure", () => {
    expect(verdicts(copies({ lost: ["a"] }))[3]).toBe("raté")
    expect(verdicts(copies({ duplicated: ["a"] }))[3]).toBe("raté")
    expect(verdicts(copies({ waiting: 1 }))[3]).toBe("non mesuré")
    expect(verdicts(copies({ on_server: 29 }))[3]).toBe("non mesuré")
    expect(verdicts(copies({ kept: 0, on_server: 0 }))[3]).toBe("non mesuré")
  })

  it("dit que rien n'est mesuré quand aucun rapport n'est arrivé", () => expect(reportTables([])).toContain("non mesurés"))
})

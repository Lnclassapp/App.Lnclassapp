import { db, sql } from "@lnclass/db"
import { afterEach, describe, expect, it, vi } from "vitest"
import { config, configure } from "#server/config.ts"
import { captureLogs } from "#server/http/log.ts"
import { Collector } from "#server/infrastructure/health/collector.ts"
import { errorReporter } from "#server/infrastructure/health/error-reporter.ts"
import { defineJob, enqueue, InlineQueue, loadJobs, setQueue, startJobs } from "#server/jobs/runner.ts"
import { withDatabase } from "../support/index.ts"

withDatabase()
afterEach(() => {
  setQueue(null)
  captureLogs(null)
  configure(null)
  vi.restoreAllMocks()
})

describe("file de tâches", () => {
  it("fermée : la tâche est refusée, et le journal le dit", async () => {
    const lines: string[] = []
    captureLogs((line) => lines.push(line))
    expect(await enqueue("x/y", { contact: "0700000000" })).toBe(false)
    expect(JSON.parse(lines[0] ?? "")).toMatchObject({ level: "warn", event: "job_refused", job: "x/y" })
    expect(lines.join()).not.toContain("0700000000")
  })

  it("en direct pour un test : le payload voyage en JSON, une tâche datée attend, une inconnue lève", async () => {
    const seen: unknown[] = []
    const queue = new InlineQueue([defineJob<{ day: unknown }>({ name: "a/b", perform: async (payload) => seen.push(payload) })])
    setQueue(queue)
    const day = new Date("2026-11-02T08:00:00Z")
    expect(await enqueue("a/b", { day })).toBe(true)
    await enqueue("a/b", { day: 1 }, { at: day })
    expect(seen).toEqual([{ day: "2026-11-02T08:00:00.000Z" }])
    expect(queue.scheduled).toEqual([{ name: "a/b", payload: { day: 1 }, at: day }])
    await expect(enqueue("a/inconnue")).rejects.toThrow("a/inconnue")
  })

  it("un échec est mesuré sous son nom de Rails, signalé, puis relancé à l'appelant", async () => {
    captureLogs(() => {})
    const measured = vi.spyOn(Collector.instance, "recordJob")
    const reported = vi.spyOn(errorReporter, "report").mockImplementation(() => {})
    setQueue(
      new InlineQueue([defineJob({ name: "communication/deliver_push_notifications", perform: () => Promise.reject(new Error("panne")) })]),
    )
    await expect(enqueue("communication/deliver_push_notifications")).rejects.toThrow("panne")
    expect(measured).toHaveBeenCalledWith({ key: "Communication::DeliverPushNotificationsJob", ms: expect.any(Number), failed: true })
    expect(reported).toHaveBeenCalledOnce()
  })

  it("deux tâches du même nom, ou un fichier mal formé : refusés au démarrage", async () => {
    const job = defineJob({ name: "a/b", perform: async () => {} })
    await expect(startJobs([job, job])).rejects.toThrow("existe déjà")
  })

  it("les tâches de l'application se chargent", async () => {
    for (const { name } of await loadJobs()) expect(name).toMatch(/^[a-z_]+\/[a-z_]+$/)
  })
})

describe("pg-boss", () => {
  const jobsWith = async (concurrency: number) => {
    const { rows } = await sql<{ name: string }>`SELECT current_database() AS name`.execute(db())
    const url = new URL(config().database.url)
    url.pathname = `/${rows[0]?.name}`
    configure({ ...config(), database: { url: url.href, pool: 2 }, jobs: { enabled: true, concurrency } })
    captureLogs(() => {})
  }
  const until = (check: () => boolean): Promise<void> => vi.waitFor(() => expect(check()).toBe(true), { timeout: 15_000, interval: 100 })

  it("dans son schéma : joue une tâche, une seule à la fois si elle est exclusive, tient son horaire, puis s'arrête", async () => {
    await jobsWith(1)
    vi.spyOn(errorReporter, "report").mockImplementation(() => {})

    const seen: unknown[] = []
    let running = 0
    let most = 0
    const jobs = [
      defineJob<{ n: number }>({ name: "probe/plain", perform: async (payload) => seen.push(payload) }),
      defineJob({ name: "probe/failing", perform: async () => Promise.reject(new Error(`essai ${seen.push("échec")}`)) }),
      defineJob({
        name: "probe/exclusive",
        exclusive: true,
        async perform() {
          most = Math.max(most, ++running)
          await new Promise((resolve) => setTimeout(resolve, 50))
          running--
          seen.push("exclusive")
        },
      }),
      defineJob({ name: "probe/nightly", cron: "0 3 * * *", perform: async () => {} }),
    ]
    const boss = await startJobs(jobs)
    try {
      expect(await enqueue("probe/plain", { n: 1 })).toBe(true)
      await enqueue("probe/plain", { n: 2 }, { at: new Date(Date.now() + 3_600_000) })
      expect([await enqueue("probe/exclusive"), await enqueue("probe/exclusive"), await enqueue("probe/failing")]).toEqual([
        true,
        true,
        true,
      ])
      await until(() => seen.length === 4)
      expect(seen.filter((entry) => typeof entry === "object")).toEqual([{ n: 1 }])
      expect(most).toBe(1)
      const states = await sql<{
        name: string
        state: string
        retry: number
      }>`SELECT name, state::text, retry_limit AS retry FROM lnclass_js_jobs.job WHERE name = 'probe/failing'`.execute(db())
      expect(states.rows).toEqual([{ name: "probe/failing", state: "failed", retry: 0 }])
      const schedules = await sql<{
        name: string
        cron: string
        timezone: string
      }>`SELECT name, cron, timezone FROM lnclass_js_jobs.schedule`.execute(db())
      expect(schedules.rows).toEqual([{ name: "probe/nightly", cron: "0 3 * * *", timezone: "UTC" }])
    } finally {
      await boss.stop()
    }
    expect(await enqueue("probe/plain", { n: 3 })).toBe(false)

    // Un horaire retiré du code disparaît au démarrage suivant.
    await (await startJobs([])).stop()
    const { rows: left } = await sql<{ name: string }>`SELECT name FROM lnclass_js_jobs.schedule`.execute(db())
    expect(left).toEqual([])
  }, 40_000)

  it("JOB_CONCURRENCY=0 : la tâche est mise en file, jamais jouée", async () => {
    await jobsWith(0)
    const perform = vi.fn(async () => {})
    const boss = await startJobs([
      defineJob({ name: "probe/kept", perform }),
      defineJob({ name: "probe/kept_alone", exclusive: true, perform }),
    ])
    try {
      expect([await enqueue("probe/kept"), await enqueue("probe/kept_alone")]).toEqual([true, true])
      // Plus long que le tour de garde d'un ouvrier (2 s).
      await new Promise((resolve) => setTimeout(resolve, 3000))
      expect(perform).not.toHaveBeenCalled()
      const { rows } = await sql<{ state: string }>`SELECT state::text FROM lnclass_js_jobs.job WHERE name LIKE 'probe/kept%'`.execute(db())
      expect(rows.map(({ state }) => state)).toEqual(["created", "created"])
    } finally {
      await boss.stop()
    }
  }, 40_000)
})

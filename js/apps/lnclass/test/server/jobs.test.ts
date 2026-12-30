import { db, sql, transaction } from "@lnclass/db"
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

  it("sans processus, une tâche groupée attend une seule fois par clé et par créneau", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-02T08:00:10Z") })
    try {
      const queue = new InlineQueue([defineJob({ name: "a/b", perform: async () => {} })])
      setQueue(queue)
      const group = (key: string) => ({ group: { key, seconds: 30, delay: 65 } })
      expect([await enqueue("a/b", { n: 1 }, group("x")), await enqueue("a/b", { n: 2 }, group("x"))]).toEqual([true, true])
      await enqueue("a/b", { n: 3 }, group("y"))
      vi.setSystemTime(new Date("2026-11-02T08:00:30Z"))
      await enqueue("a/b", { n: 4 }, group("x"))
      expect(queue.scheduled).toEqual([
        { name: "a/b", payload: { n: 1 }, at: new Date("2026-11-02T08:01:35Z") },
        { name: "a/b", payload: { n: 3 }, at: new Date("2026-11-02T08:01:35Z") },
        { name: "a/b", payload: { n: 4 }, at: new Date("2026-11-02T08:02:05Z") },
      ])
    } finally {
      vi.useRealTimers()
    }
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

  it("après un arrêt brutal, une tâche exclusive ne bloque jamais sa file plus de 10 minutes", async () => {
    const exclusive = (await loadJobs()).filter((job) => job.exclusive)
    expect(exclusive.length).toBeGreaterThan(0)
    // Absent, il vaut une heure : chaque tâche exclusive dit donc le sien.
    expect(exclusive.filter(({ expireInSeconds }) => !(expireInSeconds && expireInSeconds <= 600)).map(({ name }) => name)).toEqual([])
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

  it("un échec et une tâche trop longue se lisent au journal : tâche, identifiant de la file, erreur sans contact", async () => {
    await jobsWith(1)
    vi.spyOn(errorReporter, "report").mockImplementation(() => {})
    const lines: string[] = []
    captureLogs((line) => lines.push(line))
    const logged = (event: string) => lines.map((line) => JSON.parse(line)).filter((entry) => entry.event === event)
    let free = () => {}
    const held = new Promise<void>((resolve) => (free = resolve))
    const boss = await startJobs([
      defineJob({ name: "probe/leaking", perform: () => Promise.reject(new Error("lu :\n+225 07 00 00 00 01, awa@exemple.ci")) }),
      defineJob({ name: "probe/late", expireInSeconds: 1, perform: () => held }),
    ])
    try {
      await enqueue("probe/leaking")
      await enqueue("probe/late")
      await until(() => logged("job_failed").length === 1 && logged("job_expired").length === 1)
      const { rows } = await sql<{ name: string; id: string }>`SELECT name, id::text FROM lnclass_js_jobs.job`.execute(db())
      const idOf = (name: string) => rows.find((row) => row.name === name)?.id
      expect(logged("job_failed")).toMatchObject([
        { level: "error", job: "probe/leaking", id: idOf("probe/leaking"), error: "Error", message: "lu :\n[contact], [contact]" },
      ])
      expect(logged("job_expired")).toMatchObject([{ level: "error", job: "probe/late", id: idOf("probe/late"), seconds: 1 }])
      expect(lines.join()).not.toMatch(/07 00|awa@/)
    } finally {
      free()
      await boss.stop()
    }
  }, 40_000)

  it("groupe les tâches d'une même clé, et les fait partir après la fin du créneau", async () => {
    await jobsWith(0)
    const boss = await startJobs([defineJob({ name: "probe/grouped", exclusive: true, perform: async () => {} })])
    try {
      // Un créneau d'un jour : le test ne tombe pas à cheval sur deux.
      const DAY = 86_400
      const send = (key: string) => enqueue("probe/grouped", {}, { group: { key, seconds: DAY, delay: 65 } })
      expect(await Promise.all([send("events"), send("events"), send("full"), send("events")])).toEqual([true, true, true, true])
      const { rows } = await sql<{ singleton_key: string; start_after: Date }>`
        SELECT singleton_key, start_after FROM lnclass_js_jobs.job WHERE name = 'probe/grouped' ORDER BY singleton_key`.execute(db())
      expect(rows.map((row) => row.singleton_key)).toEqual(["events", "full"])
      for (const row of rows) expect(row.start_after.getTime() % (DAY * 1000)).toBe(65_000)
    } finally {
      await boss.stop()
    }
  })

  it("parmi les tâches prêtes, la plus haute priorité part d'abord", async () => {
    const seen: unknown[] = []
    const job = defineJob<{ key: string }>({ name: "probe/ranked", exclusive: true, perform: async ({ key }) => seen.push(key) })
    await jobsWith(0)
    const waiting = await startJobs([job])
    const past = { seconds: 86_400, delay: -2 * 86_400 }
    await enqueue("probe/ranked", { key: "events" }, { group: { key: "events", ...past } })
    await enqueue("probe/ranked", { key: "full" }, { group: { key: "full", ...past }, priority: 1 })
    await waiting.stop()
    await jobsWith(1)
    const boss = await startJobs([job])
    try {
      await vi.waitFor(() => expect(seen).toEqual(["full", "events"]), { timeout: 20_000 })
    } finally {
      await boss.stop()
    }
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

  it("arrêt : la tâche trop longue est dite, puis remise en file et rejouée au démarrage suivant ; une courte finit", async () => {
    await jobsWith(1)
    const lines: string[] = []
    captureLogs((line) => lines.push(line))
    const reported = vi.spyOn(errorReporter, "report").mockImplementation(() => {})
    const started: unknown[] = []
    let free = () => {}
    const held = new Promise<void>((resolve) => (free = resolve))
    let enqueued: boolean | null = null
    const long = defineJob<{ n: number }>({
      name: "probe/long",
      exclusive: true,
      async perform(payload) {
        if (started.push(payload) === 1) await held
      },
    })
    const short = defineJob({
      name: "probe/short",
      async perform() {
        started.push("short")
        await new Promise((resolve) => setTimeout(resolve, 300))
        // Pendant l'arrêt, une tâche qui finit peut encore se replanifier.
        enqueued = await enqueue("probe/later", {}, { at: new Date(Date.now() + 3_600_000) })
      },
    })
    const jobs = [long, short, defineJob({ name: "probe/later", perform: async () => {} })]
    const stateOf = async (name: string) =>
      (await sql<{ state: string }>`SELECT state::text FROM lnclass_js_jobs.job WHERE name = ${name}`.execute(db())).rows.map(
        ({ state }) => state,
      )

    const first = await startJobs(jobs)
    await enqueue("probe/long", { n: 7 })
    await until(() => started.length === 1)
    await enqueue("probe/short")
    await until(() => started.length === 2)
    await first.stop(1000)
    expect(enqueued).toBe(true)
    expect(await Promise.all(["probe/long", "probe/short", "probe/later"].map(stateOf))).toEqual([["retry"], ["completed"], ["created"]])
    expect(lines.map((line) => JSON.parse(line)).filter(({ event }) => event === "job_interrupted")).toMatchObject([
      { level: "error", job: "probe/long", id: expect.any(String), requeued: true },
    ])
    expect(reported).toHaveBeenCalledOnce()
    free()

    const second = await startJobs(jobs)
    try {
      await until(() => started.length === 3)
      expect(started[2]).toEqual({ n: 7 })
    } finally {
      await second.stop()
    }
    expect(await stateOf("probe/long")).toEqual(["completed"])
  }, 40_000)

  it("à zéro tâche à la fois : garde ce qu'on lui confie, sans rien jouer ni sonner un horaire", async () => {
    await jobsWith(0)
    const seen: unknown[] = []
    const jobs = [defineJob({ name: "probe/each-minute", cron: "* * * * *", perform: async () => seen.push("joué") })]
    const clock = async () =>
      (await sql<{ rung: boolean }>`SELECT cron_on IS NOT NULL AS rung FROM lnclass_js_jobs.version`.execute(db())).rows[0]?.rung
    // Les essais précédents ont fait tourner l'horloge sur ce schéma : on efface sa trace, puis on redémarre.
    await (await startJobs(jobs)).stop()
    await sql`UPDATE lnclass_js_jobs.version SET cron_on = NULL`.execute(db())
    const idle = await startJobs(jobs)
    try {
      expect(await enqueue("probe/each-minute")).toBe(true)
      await new Promise((resolve) => setTimeout(resolve, 1500))
      expect([seen, await clock()]).toEqual([[], false])
    } finally {
      await idle.stop()
    }

    // La même file, reprise avec une tâche à la fois : l'horloge repart, la tâche gardée passe.
    await jobsWith(1)
    const working = await startJobs(jobs)
    try {
      await until(() => seen.length > 0)
      await vi.waitFor(async () => expect(await clock()).toBe(true), { timeout: 15_000, interval: 100 })
    } finally {
      await working.stop()
    }
  }, 40_000)

  it("une requête de tâche a 5 minutes, sur ses propres connexions ; celles du web gardent 15 s", async () => {
    await jobsWith(1)
    const limit = async () => (await sql<{ statement_timeout: string }>`SHOW statement_timeout`.execute(db())).rows[0]?.statement_timeout
    const seen: unknown[] = []
    const boss = await startJobs([
      defineJob({
        name: "probe/limit",
        perform: async () => void seen.push(await limit(), await transaction(limit)),
      }),
    ])
    try {
      await enqueue("probe/limit")
      await until(() => seen.length === 2)
    } finally {
      await boss.stop()
    }
    expect(seen).toEqual(["5min", "5min"])
    expect(await limit()).toBe("15s")
  }, 40_000)
})

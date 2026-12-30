import { beforeEach, describe, expect, it } from "vitest"
import type { HqBatch, HqFact } from "../../../src/analytics/entities/hq-fact.ts"
import { HqRefused } from "../../../src/analytics/ports/hq-gateway-port.ts"
import { SendFactsToHq } from "../../../src/analytics/use-cases/send-facts-to-hq.ts"

const HOUR = 3_600_000
let now: Date
let reached: Date
let sent: HqBatch[]
let events: HqFact[]
let state: Map<string, HqFact>
let stateReads: number
let failAt: number | null
let onSlice: () => void
let lags: () => boolean
let refused: (fact: HqFact) => boolean
let dropped: string[]

const classroom = { id: "c1", name: "3e 2", school: { id: "e1", name: "Lycée", drena: { id: "d1", name: "Abidjan 1" } } }
const done = (at: string, id = at): HqFact => ({ id, at: new Date(at), kind: "exercise_completed", classroom, material: "SVT" })
const saved = (students: number, active = true): HqFact => ({
  id: String(Math.random()),
  at: now,
  kind: "classroom_saved",
  classroom,
  active,
  students,
  teachers: [],
})
const build = () =>
  new SendFactsToHq({
    clock: { now: () => now },
    onDropped: ({ id }) => dropped.push(id),
    facts: {
      events: async ({ after, upTo }) => events.filter(({ at }) => at > after && at <= upTo),
      state: async function* () {
        stateReads++
        for (const entry of state) {
          onSlice()
          yield new Map([entry])
        }
      },
    },
    gateway: {
      send: async (batch) => {
        if (failAt !== null && sent.length >= failAt) throw new Error("coupé")
        if (batch.facts.some(refused)) throw new HqRefused("statut 422")
        sent.push(batch)
        if (batch.complete_until > reached && !lags()) reached = batch.complete_until
        return reached
      },
    },
  })
/** Sans la question de départ, qui ne promet rien. */
const batches = () => sent.filter(({ complete_until }) => complete_until.getTime() > 0)
const kinds = () => batches().flatMap(({ facts }) => facts.map(({ kind }) => kind))

beforeEach(() => {
  now = new Date("2026-10-07T12:00:00Z")
  reached = new Date("2026-10-07T11:00:00Z")
  sent = []
  events = []
  state = new Map()
  stateReads = 0
  failAt = null
  onSlice = () => {}
  lags = () => false
  refused = () => false
  dropped = []
})

describe("l'envoi des faits", () => {
  it("part de ce que HQ a déjà, s'arrête une minute avant maintenant et le promet", async () => {
    events = [done("2026-10-07T11:00:00Z"), done("2026-10-07T11:30:00Z"), done("2026-10-07T11:59:30Z")]
    expect(await build().call()).toEqual({ events: 1, changes: 0, dropped: 0, caughtUp: true })
    expect(batches()).toEqual([{ complete_until: new Date("2026-10-07T11:59:00Z"), facts: [events[1]] }])
  })

  it("donne un signe de vie même sans rien à dire", async () => {
    await build().call()
    expect(batches()).toEqual([{ complete_until: new Date("2026-10-07T11:59:00Z"), facts: [] }])
  })

  it("commence 30 jours en arrière avec une base neuve", async () => {
    reached = new Date(0)
    events = [done("2026-09-01T10:00:00Z"), done("2026-09-10T10:00:00Z")]
    expect(await build().call()).toMatchObject({ events: 1, caughtUp: true })
  })

  it("coupe à 500 faits, et seul le dernier paquet promet la suite", async () => {
    events = Array.from({ length: 1001 }, (_, index) => done(new Date(reached.getTime() + 1000 * (index + 1)).toISOString()))
    await build().call()
    expect(batches().map(({ facts }) => facts.length)).toEqual([500, 500, 1])
    expect(batches().map(({ complete_until }) => complete_until.toISOString())).toEqual([
      "2026-10-07T11:00:00.000Z",
      "2026-10-07T11:00:00.000Z",
      "2026-10-07T11:59:00.000Z",
    ])
  })

  it("coupe aussi avant 1 Mo", async () => {
    const material = "é".repeat(100_000)
    events = Array.from({ length: 5 }, (_, index) => ({
      id: String(index),
      at: new Date(`2026-10-07T11:3${index}:00Z`),
      kind: "exercise_completed",
      classroom,
      material,
    }))
    await build().call()
    for (const batch of batches()) expect(Buffer.byteLength(JSON.stringify(batch))).toBeLessThan(1_000_000)
    expect(kinds()).toHaveLength(5)
  })

  it("rend la main après quatre minutes de rattrapage", async () => {
    reached = new Date(now.getTime() - 48 * HOUR)
    events = [done("2026-10-06T10:00:00Z")]
    const sender = build()
    const read = events
    Object.defineProperty(read, "filter", {
      value: (keep: (fact: HqFact) => boolean) => {
        now = new Date(now.getTime() + 3 * 60_000)
        return [...read].filter(keep)
      },
    })
    expect(await sender.call()).toMatchObject({ caughtUp: false })
  })
})

describe("un fait refusé", () => {
  it("est écarté et signalé, sans bloquer les autres ni la promesse", async () => {
    events = Array.from({ length: 9 }, (_, index) => done(`2026-10-07T11:3${index}:00Z`, String(index)))
    refused = ({ id }) => id === "4" || id === "8"
    expect(await build().call()).toEqual({ events: 9, changes: 0, dropped: 2, caughtUp: true })
    expect(dropped).toEqual(["4", "8"])
    expect(batches().flatMap(({ facts }) => facts.map(({ id }) => id))).toEqual(["0", "1", "2", "3", "5", "6", "7"])
    expect(reached).toEqual(new Date("2026-10-07T11:59:00Z"))
  })

  it("en trop grand nombre, arrête tout sans avancer : c'est le contrat qui a changé", async () => {
    events = Array.from({ length: 60 }, (_, index) => done(new Date(reached.getTime() + 1000 * (index + 1)).toISOString()))
    refused = () => true
    await expect(build().call()).rejects.toBeInstanceOf(HqRefused)
    expect(reached).toEqual(new Date("2026-10-07T11:00:00Z"))
  })
})

describe("l'état des classes", () => {
  const minuteLater = () => {
    now = new Date(now.getTime() + 60_000)
    sent = []
  }

  it("part avant les événements, sans rien promettre, puis seulement quand il change", async () => {
    events = [done("2026-10-07T11:30:00Z")]
    state.set("c1", saved(40))
    const sender = build()
    await sender.call()
    expect(kinds()).toEqual(["classroom_saved", "exercise_completed"])
    expect(batches()[0]?.complete_until).toEqual(new Date("2026-10-07T11:00:00Z"))
    minuteLater()
    state.set("c1", saved(40))
    expect(await sender.call()).toMatchObject({ changes: 0 })
    minuteLater()
    state.set("c1", saved(41))
    expect(await sender.call()).toMatchObject({ changes: 1 })
  })

  it("ferme une classe effacée, une seule fois", async () => {
    state.set("c1", saved(40))
    const sender = build()
    await sender.call()
    minuteLater()
    state.clear()
    await sender.call()
    expect(batches().flatMap(({ facts }) => facts)).toMatchObject([{ kind: "classroom_saved", active: false, teachers: [] }])
    minuteLater()
    expect(await sender.call()).toMatchObject({ changes: 0 })
  })

  it("dit un enseignant une fois, et se tait quand il disparaît : son effacement a son propre fait", async () => {
    const teacher = { id: "t1", name: "Awa Exemple", contact: null }
    state.set("teacher:t1", { id: "f1", at: now, kind: "teacher_saved", teacher, joined_at: now, schools: [] })
    const sender = build()
    expect(await sender.call()).toMatchObject({ changes: 1 })
    minuteLater()
    expect(await sender.call()).toMatchObject({ changes: 0 })
    minuteLater()
    state.clear()
    expect(await sender.call()).toMatchObject({ changes: 0 })
  })

  it("repart si l'envoi a été coupé, ou si HQ a perdu sa mémoire", async () => {
    state.set("c1", saved(40))
    const sender = build()
    failAt = 1
    await expect(sender.call()).rejects.toThrow("coupé")
    failAt = null
    minuteLater()
    expect(await sender.call()).toMatchObject({ changes: 1 })
    minuteLater()
    reached = new Date(0)
    expect(await sender.call()).toMatchObject({ changes: 1 })
  })

  it("repart après une réponse perdue, même revenu à sa valeur d'avant", async () => {
    state.set("c1", saved(40))
    const sender = build()
    await sender.call()
    minuteLater()
    state.set("c1", saved(41))
    failAt = 1
    await expect(sender.call()).rejects.toThrow("coupé")
    failAt = null
    minuteLater()
    state.set("c1", saved(40))
    expect(await sender.call()).toMatchObject({ changes: 1 })
  })

  it("envoie chaque tranche avant de lire la suivante", async () => {
    for (const key of ["c1", "c2", "c3"]) state.set(key, saved(40))
    const sentBefore: number[] = []
    onSlice = () => sentBefore.push(kinds().length)
    await build().call()
    expect(sentBefore).toEqual([0, 1, 2])
  })

  it("rend la main après quatre minutes, sans rien promettre ni fermer, puis reprend où il en était", async () => {
    for (const key of ["c1", "c2", "c3"]) state.set(key, saved(40))
    events = [done("2026-10-07T11:30:00Z")]
    const sender = build()
    onSlice = () => {
      now = new Date(now.getTime() + 3 * 60_000)
    }
    expect(await sender.call()).toEqual({ events: 0, changes: 2, dropped: 0, caughtUp: false })
    expect(reached).toEqual(new Date("2026-10-07T11:00:00Z"))
    onSlice = () => {}
    expect(await sender.call({ only: "events" })).toEqual({ events: 1, changes: 1, dropped: 0, caughtUp: true })
    expect(kinds()).toEqual([...Array(3).fill("classroom_saved"), "exercise_completed"])
  })

  it("ne ferme aucune classe tant que l'état n'est pas entièrement relu", async () => {
    for (const key of ["c1", "c2", "c3"]) state.set(key, saved(40))
    const sender = build()
    await sender.call()
    minuteLater()
    state.delete("c2")
    onSlice = () => {
      now = new Date(now.getTime() + 5 * 60_000)
    }
    expect(await sender.call()).toMatchObject({ changes: 0, caughtUp: false })
    onSlice = () => {}
    expect(await sender.call()).toMatchObject({ changes: 1, caughtUp: true })
    expect(batches().at(-2)).toMatchObject({ facts: [{ kind: "classroom_saved", active: false }] })
  })

  it("s'arrête si HQ recule entre deux tranches, puis lui renvoie tout", async () => {
    for (const key of ["c1", "c2", "c3"]) state.set(key, saved(40))
    const sender = build()
    onSlice = () => {
      if (kinds().length === 1) reached = new Date(0)
    }
    // Une base restaurée répond son ancienne heure, même à un paquet qui redit la nouvelle.
    lags = () => reached.getTime() === 0
    await expect(sender.call()).rejects.toThrow("reculé")
    onSlice = () => {}
    lags = () => false
    expect(await sender.call()).toMatchObject({ changes: 3, caughtUp: true })
  })

  describe("un passage « événements »", () => {
    const only = { only: "events" } as const

    it("n'y touche pas, et envoie les événements", async () => {
      state.set("c1", saved(40))
      const sender = build()
      await sender.call()
      minuteLater()
      state.set("c1", saved(41))
      events = [done("2026-10-07T11:59:30Z")]
      expect(await sender.call(only)).toEqual({ events: 1, changes: 0, dropped: 0, caughtUp: true })
      expect(stateReads).toBe(1)
      minuteLater()
      expect(await sender.call()).toMatchObject({ changes: 1 })
    })

    it("l'envoie quand même après un redémarrage, ou si HQ a perdu sa mémoire", async () => {
      state.set("c1", saved(40))
      const sender = build()
      expect(await sender.call(only)).toMatchObject({ changes: 1 })
      minuteLater()
      reached = new Date(0)
      expect(await sender.call(only)).toMatchObject({ changes: 1 })
    })

    it("l'envoie quand même après une réponse perdue", async () => {
      state.set("c1", saved(40))
      const sender = build()
      await sender.call()
      minuteLater()
      state.set("c1", saved(41))
      failAt = 1
      await expect(sender.call()).rejects.toThrow("coupé")
      failAt = null
      minuteLater()
      expect(await sender.call(only)).toMatchObject({ changes: 1 })
    })

    it("l'envoie avant de promettre la suite, si HQ était en panne au passage complet", async () => {
      state.set("c1", saved(40))
      const sender = build()
      await sender.call()
      minuteLater()
      state.set("c1", saved(41))
      failAt = 0
      await expect(sender.call()).rejects.toThrow("coupé")
      await expect(sender.call(only)).rejects.toThrow("coupé")
      failAt = null
      minuteLater()
      events = [done("2026-10-07T12:00:30Z")]
      expect(await sender.call(only)).toMatchObject({ events: 1, changes: 1 })
      expect(batches()).toMatchObject([
        { complete_until: new Date("2026-10-07T11:59:00Z"), facts: [{ kind: "classroom_saved", students: 41 }] },
        { complete_until: new Date("2026-10-07T12:01:00Z"), facts: [{ kind: "exercise_completed" }] },
      ])
      minuteLater()
      expect(await sender.call(only)).toMatchObject({ changes: 0 })
      expect(stateReads).toBe(2)
    })
  })
})

// Toutes les façons de tomber en panne : app tuée ou courant coupé à chaque point d'attente, serveur coupé avant ou après
// l'écriture, réponse perdue, disque qui refuse, page et service worker entrelacés.
import type { SyncResult } from "@lnclass/trial-contract"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { type Budget, chooseRandomly, exploreAll, seeded } from "../src/testing/index.ts"
import { play, type Setting, type SimulatedPhone } from "./crash.support.ts"
import { ids, rejected } from "./support.ts"

// Des milliers de disques pleins simulés : leurs avertissements noieraient le reste.
beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => undefined)
})

const SETTINGS: [string, Setting][] = [
  ["transaction et verrou", { atomic: true, locked: true }],
  ["transaction, sans verrou", { atomic: true, locked: false }],
  ["ni transaction ni verrou", { atomic: false, locked: false }],
]

/** Deux copies rendues à la suite ; après une panne, la page redémarre et envoie. */
function onePage(phone: SimulatedPhone): void {
  phone.world.start("page", async (context, first) => {
    const queue = phone.queueIn(context)
    if (first) for (const id of ids(2, "awa")) await phone.handIn(queue, id, "drawn")
    else await queue.flush()
  })
}

/** La page de mesures rejoue son lien, donc le même id, à chaque démarrage. */
function sameLink(phone: SimulatedPhone): void {
  phone.world.start("page", async (context) => {
    await phone.handIn(phone.queueIn(context), "awa-1")
  })
}

/** La page rend une copie pendant que le service worker envoie. */
function pageAndWorker(phone: SimulatedPhone): void {
  phone.world.start("page", async (context) => {
    await phone.handIn(phone.queueIn(context), "awa-1")
  })
  phone.world.start("worker", async (context) => {
    await phone.queueIn(context).flush()
  })
}

/** Awa rend une copie, se déconnecte ; Koffi se connecte et rend la sienne. Le cookie change avant ou après la page. */
function sharedPhone(phone: SimulatedPhone): void {
  phone.world.start("page", async (context, first) => {
    const queue = phone.queueIn(context)
    if (first) await phone.handIn(queue, "awa-1")
    else await queue.flush()
    if (!first) return
    await phone.world.script("élève", {
      déconnexion: () => {
        phone.account.id = null
      },
      "cookie de Koffi": () => {
        phone.server.cookie = "koffi"
      },
      "session de Koffi": () => {
        phone.account.id = "koffi"
      },
    })
    if (context.alive) await phone.handIn(queue, "koffi-1")
  })
}

/** DEEP=1 : une panne de plus par scénario (quelques minutes). */
const MORE = process.env.DEEP ? 1 : 0

const SCENARIOS: [string, (phone: SimulatedPhone) => void, Budget][] = [
  ["une page", onePage, { delays: 1, faults: 2 }],
  ["le même lien rejoué", sameLink, { delays: 0, faults: 2 }],
  ["page et service worker", pageAndWorker, { delays: 2, faults: 1 + MORE }],
  ["téléphone partagé", sharedPhone, { delays: 1, faults: 1 + MORE }],
]

describe.each(SCENARIOS)("toutes les suites possibles : %s", (_scenario, scenario, budget) => {
  test.each(SETTINGS)("%s", { timeout: 600_000 }, async (_setting, setting) => {
    let faulty = 0
    let kept = 0
    const runs = await exploreAll(async (choose) => {
      const phone = await play(setting, budget, choose, scenario)
      if (phone.world.faults > 0) faulty += 1
      kept += phone.kept.size
    })
    console.info(`${runs} suites, dont ${faulty} avec panne ; ${kept} copies promises, 0 perdue`)
    // Une exploration qui ne casse rien, ou ne garde rien, ne prouverait rien.
    expect(runs).toBeGreaterThan(200)
    expect(faulty).toBeGreaterThan(runs / 2)
    expect(kept).toBeGreaterThan(runs / 2)
  })
})

describe("au hasard, avec beaucoup de copies et de pannes", () => {
  test.each(SETTINGS)("%s", async (_name, setting) => {
    let faults = 0
    for (let seed = 1; seed <= 300; seed += 1) {
      const random = seeded(seed)
      const phone = await play(setting, { delays: 1e9, faults: 12 }, chooseRandomly(random, 0.05), (one) => crowded(one, random)).catch(
        (failure: Error) => {
          throw new Error(`graine ${seed} : ${failure.message}`)
        },
      )
      faults += phone.world.faults
    }
    expect(faults).toBeGreaterThan(750)
  })
})

/** 12 copies rendues par groupes, dont une empoisonnée, une refusée et une « plus tard » ; le service worker envoie sans cesse. */
function crowded(phone: SimulatedPhone, random: () => number): void {
  const todo = ids(12, "awa")
  phone.server.scripted.set("awa-003", rejected("awa-003", "invalid") as SyncResult)
  phone.server.poison.set("awa-005", random() < 0.5 ? "http_500" : "http_422")
  phone.server.scripted.set("awa-007", rejected("awa-007", "paused") as SyncResult)
  phone.world.start("page", async (context) => {
    const queue = phone.queueIn(context)
    while (todo.length > 0) {
      const group = todo.splice(0, 1 + Math.floor(random() * 3))
      await Promise.all(group.map((id) => phone.handIn(queue, id)))
    }
    await queue.flush()
  })
  phone.world.start("worker", async (context) => {
    const queue = phone.queueIn(context)
    for (let turn = 0; turn < 4; turn += 1) await queue.flush()
  })
}

import { CRITERIA, type ServerCopy } from "@lnclass/trial-contract"
import type { KeptCopy } from "@lnclass/trial-queue"
import { describe, expect, it, vi } from "vitest"
import { type Comparison, compareCopies } from "../../src/measures/compare.ts"
import { Interrupted, MIN_FRAMES, recordFrames, summarize } from "../../src/measures/frames.ts"
import { isLaunchable } from "../../src/measures/launches.ts"
import { copiesVerdict, framesVerdict, launchVerdict, MIN_COPIES, median } from "../../src/measures/verdict.ts"

const entry = (id: string, kept = true) => ({ id, student: "a", at: "", kept })
const onPhone = (id: string, status: KeptCopy["status"]) => ({ client_copy_id: id, status }) as KeptCopy
const atServer = (id: string) => ({ client_copy_id: id }) as ServerCopy

describe("journal ↔ serveur", () => {
  it("range chaque copie : reçue, en attente, perdue, en double, interrompue", () => {
    const journal = [entry("reçue"), entry("attend"), entry("perdue"), entry("double"), entry("refusée"), entry("coupée", false)]
    const phone = [onPhone("attend", "pending"), onPhone("refusée", "rejected"), onPhone("reçue", "synced")]
    expect(compareCopies(journal, phone, ["reçue", "double", "double"].map(atServer))).toEqual({
      kept: 5,
      on_server: 2,
      lost: ["perdue", "refusée"],
      duplicated: ["double"],
      waiting: 1,
      interrupted: 1,
    })
  })

  it("« envoyée » sur le téléphone mais absente du serveur : perdue", () => {
    expect(compareCopies([entry("a")], [onPhone("a", "synced")], []).lost).toEqual(["a"])
  })

  it("app tuée avant la fin : une copie retrouvée compte, même si le journal ne la dit pas gardée", () => {
    expect(compareCopies([entry("a", false)], [onPhone("a", "pending")], [])).toMatchObject({ kept: 1, waiting: 1 })
    expect(compareCopies([entry("a", false)], [], [atServer("a")])).toMatchObject({ kept: 1, on_server: 1 })
  })
})

describe("vert, rouge ou non mesuré", () => {
  const good: Comparison = { kept: MIN_COPIES, on_server: MIN_COPIES, lost: [], duplicated: [], waiting: 0, interrupted: 0 }

  it("démarrage : jamais vert sous 10 mesures ; les 10 derniers comptent, lents compris", () => {
    expect(launchVerdict([])).toBe("unmeasured")
    expect(launchVerdict(Array(CRITERIA.launches - 1).fill(100))).toBe("unmeasured")
    expect(launchVerdict(Array(10).fill(CRITERIA.launch_median_ms))).toBe("ok")
    expect(launchVerdict(Array(10).fill(CRITERIA.launch_median_ms + 1))).toBe("bad")
    expect(launchVerdict([...Array(10).fill(100), ...Array(10).fill(9_000)])).toBe("bad")
  })

  it("médiane, sans toucher à la liste", () => {
    const values = [30, 10, 20, 40]
    expect(median(values)).toBe(25)
    expect(median([3, 1, 2])).toBe(2)
    expect(median([])).toBeNull()
    expect(values).toEqual([30, 10, 20, 40])
  })

  it("fluidité : 90 % d'images sous 33 ms, et assez d'images", () => {
    const sample = (frames: number, under_33ms: number) => framesVerdict({ gesture: "scroll", frames, under_33ms, worst_ms: 0 })
    expect(framesVerdict(undefined)).toBe("unmeasured")
    expect(sample(0, 0)).toBe("unmeasured")
    expect(sample(200, 180)).toBe("ok")
    expect(sample(200, 179)).toBe("bad")
    expect(sample(MIN_FRAMES - 1, MIN_FRAMES - 1)).toBe("unmeasured")
    // 5 secondes et 20 images : le téléphone rame, on ne demande pas de recommencer.
    expect(sample(20, 0)).toBe("bad")
  })

  it("copies : une perte ou un double est rouge ; une attente ou trop peu de copies n'est jamais vert", () => {
    expect(copiesVerdict(null)).toBe("unmeasured")
    expect(copiesVerdict(good)).toBe("ok")
    expect(copiesVerdict({ ...good, kept: MIN_COPIES - 1 })).toBe("unmeasured")
    expect(copiesVerdict({ ...good, waiting: 1 })).toBe("unmeasured")
    expect(copiesVerdict({ ...good, lost: ["a"], waiting: 1 })).toBe("bad")
    expect(copiesVerdict({ ...good, kept: 1, duplicated: ["a"] })).toBe("bad")
  })

  it("un rechargement ou une app passée derrière n'est pas un démarrage", () => {
    expect(isLaunchable({ type: "navigate", workerStart: 0 }, false)).toBe(true)
    expect(isLaunchable({ type: "reload", workerStart: 0 }, false)).toBe(false)
    expect(isLaunchable({ type: "navigate", workerStart: 0 }, true)).toBe(false)
    expect(isLaunchable(undefined, false)).toBe(false)
  })
})

describe("les images", () => {
  function clock(times: number[], hiddenAt = Number.POSITIVE_INFINITY) {
    let turn = 0
    return {
      requestFrame: (run: (time: number) => void) => {
        const time = times[turn++]
        if (time !== undefined) queueMicrotask(() => run(time))
      },
      hidden: () => turn > hiddenAt,
    }
  }

  it("compte tous les intervalles, la pire image comprise ; 33 ms pile est lent", () => {
    expect(summarize("scroll", [0, 16, 49, 60, 560])).toEqual({ gesture: "scroll", frames: 4, under_33ms: 2, worst_ms: 500 })
    expect(summarize("scroll", [5])).toEqual({ gesture: "scroll", frames: 0, under_33ms: 0, worst_ms: 0 })
  })

  it("avance le geste selon l'heure et s'arrête à la fin", async () => {
    const step = vi.fn()
    expect(await recordFrames("drag", 100, step, clock([1000, 1050, 1099, 1100, 1200]))).toMatchObject({ frames: 3 })
    expect(step.mock.calls.flat()).toEqual([0, 0.5, 0.99])
  })

  it("écran éteint : toute la mesure est jetée", async () => {
    await expect(recordFrames("drag", 100, () => undefined, clock([0, 20, 40, 60], 2))).rejects.toBeInstanceOf(Interrupted)
  })

  it("un geste qui échoue arrête la mesure au lieu de la fausser", async () => {
    const fail = () => {
      throw new Error("rien n'a bougé")
    }
    await expect(recordFrames("drag", 100, fail, clock([0, 20, 40]))).rejects.toThrow("rien n'a bougé")
  })
})

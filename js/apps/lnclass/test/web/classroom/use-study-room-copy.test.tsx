// @vitest-environment happy-dom
import { act } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { StudyRoomCopyModel } from "#contracts/classroom/study-room-copies.ts"
import { StudyRoomCopy } from "#web/screens/classroom/study-room-copies/show.tsx"
import { studyRoomDraftKey } from "#web/screens/classroom/study-room-helper.ts"
import { readDraft } from "#web/screens/classroom/use-study-room-copy.ts"
import { one } from "../communication/support.tsx"
import { mountFor } from "./student-support.tsx"
import { question } from "./study-room-support.ts"

const TEXTS = {
  saved: "Réponse enregistrée",
  device: "Enregistré sur cet appareil. En attente de connexion.",
  rejected: "Cette réponse n’a pas pu être enregistrée. Recharge la page pour reprendre ta copie.",
}
const KEY = studyRoomDraftKey("s1", "abc")
/** La même séance dans une page de Rails : le numéro du compte à la place de sa clé d'appareil. */
const RAILS_KEY = "lnclass:study-room:s1:77"
const SESSION = "/salle-de-revision/classe/c1/seances/s1"
type Reply = { status: number; body: unknown } | Error
let calls: { url: string; revision: number; answers: unknown }[]
let replies: Reply[]
let assigned: string[]

beforeEach(() => {
  calls = []
  replies = []
  assigned = []
  localStorage.clear()
  vi.stubGlobal("fetch", async (url: string, { body }: RequestInit = {}) => {
    calls.push({ url, ...(JSON.parse(String(body)) as { revision: number; answers: unknown }) })
    const reply = replies.shift()
    if (!reply) throw new TypeError("réponse non prévue")
    if (reply instanceof Error) throw reply
    return Response.json(reply.body, { status: reply.status })
  })
  vi.spyOn(window.location, "assign").mockImplementation((url) => void assigned.push(String(url)))
  vi.useFakeTimers({ shouldAdvanceTime: true })
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const saved = (revision: number, stored: boolean, remaining = 50): Reply => ({
  status: 200,
  body: { status: "saved", stored, revision, remaining },
})
const open = async (given: Partial<StudyRoomCopyModel> = {}) => {
  const copy: StudyRoomCopyModel = {
    publicId: "s1",
    title: "Révision du soir",
    room: { kind: "classe", publicId: "c1", name: "3e A" },
    remaining: 600,
    revision: 1,
    answers: { q1: "ancienne" },
    questions: [question(), question({ key: "q2" })],
    railsDraftKey: RAILS_KEY,
    ...given,
  }
  const root = await mountFor(<StudyRoomCopy copy={copy} />, { shell: { offlineKey: "abc" } })
  const field = one<HTMLTextAreaElement>(root, "[name='answers[q1]']")
  const status = () => one(root, "#study_room_save_status").textContent
  const type = async (text: string) => {
    await act(async () => {
      field.value = text
      field.dispatchEvent(new Event("input", { bubbles: true }))
    })
    await act(() => vi.advanceTimersByTimeAsync(700))
  }
  return { root, field, status, type }
}

describe("les réponses du serveur à l'envoi d'une copie", () => {
  it("version gardée : la copie est enregistrée et le brouillon n'est plus à envoyer", async () => {
    replies.push(saved(2, true))
    const { status, type } = await open()
    await type("nouvelle")
    expect(calls).toEqual([{ url: `/api${SESSION}/copie`, revision: 2, answers: { q1: "nouvelle", q2: "" } }])
    expect(status()).toBe(TEXTS.saved)
    expect(readDraft(KEY)?.unsynced).toBe(false)
  })

  it("version ignorée, contenu différent : renvoyée comme la suivante", async () => {
    replies.push(saved(5, false), saved(6, true))
    const { status, type } = await open()
    await type("nouvelle")
    expect(calls.map(({ revision }) => revision)).toEqual([2, 6])
    expect(status()).toBe(TEXTS.saved)
    expect(readDraft(KEY)).toMatchObject({ revision: 6, unsynced: false })
  })

  it("jamais dite enregistrée tant que le serveur ne la prend pas, et sans boucle", async () => {
    replies.push(saved(5, false), saved(6, false), saved(7, false), saved(8, false), saved(9, false))
    const { status, type } = await open()
    await type("nouvelle")
    expect(status()).toBe(TEXTS.device)
    expect(readDraft(KEY)?.unsynced).toBe(true)
    expect(calls).toHaveLength(4)
  })

  it("version ignorée mais contenu déjà reçu : simple accusé de réception", async () => {
    replies.push(saved(5, false))
    const { status, type } = await open()
    await type("ancienne")
    expect(calls).toHaveLength(1)
    expect(status()).toBe(TEXTS.saved)
  })

  it.each([422, 404])("refus définitif (%i) : dit, plus à renvoyer, sans boucle", async (code) => {
    replies.push({ status: code, body: { status: "invalid" } })
    const { status, type } = await open()
    await type("nouvelle")
    expect(status()).toBe(TEXTS.rejected)
    expect(readDraft(KEY)?.unsynced).toBe(false)
    expect(calls).toHaveLength(1)
  })

  it("serveur en panne ou réseau coupé : gardée sur l'appareil", async () => {
    replies.push({ status: 503, body: {} }, new TypeError("network"))
    const { status, type } = await open()
    for (const text of ["un", "deux"]) {
      await type(text)
      expect(status()).toBe(TEXTS.device)
      expect(readDraft(KEY)?.unsynced).toBe(true)
    }
  })

  it.each([409, 403])("séance finie ou élève retiré (%i) : retour à la séance", async (code) => {
    replies.push({ status: code, body: { status: "expired" } })
    const { type } = await open()
    await type("trop tard")
    expect(assigned).toEqual([SESSION])
  })
})

describe("sur l'appareil", () => {
  it("un brouillon plus récent revient dans les champs et repart au serveur", async () => {
    const entries = [
      ["answers[q1]", "écrite hors ligne"],
      ["answers[q2]", ""],
    ]
    localStorage.setItem(KEY, JSON.stringify({ revision: 4, entries, unsynced: true }))
    replies.push(saved(4, true))
    const { field, root } = await open()
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect(field.value).toBe("écrite hors ligne")
    expect(calls).toMatchObject([{ revision: 4, answers: { q1: "écrite hors ligne" } }])
    expect(one(root, "#study_room_progress").textContent).toContain("1")
  })

  it("le brouillon d'une page de Rails revient aussi, part au serveur et quitte son ancienne clé", async () => {
    const entries = [["answers[q1]", "écrite dans Rails"]]
    localStorage.setItem(RAILS_KEY, JSON.stringify({ revision: 4, entries, unsynced: true }))
    localStorage.setItem(KEY, JSON.stringify({ revision: 3, entries: [["answers[q1]", "plus ancienne"]], unsynced: true }))
    replies.push({ status: 503, body: {} })
    const { field, status } = await open()
    await act(() => vi.advanceTimersByTimeAsync(10))
    expect([field.value, status()]).toEqual(["écrite dans Rails", TEXTS.device])
    expect(calls).toMatchObject([{ revision: 4, answers: { q1: "écrite dans Rails" } }])
    expect([localStorage.getItem(RAILS_KEY), readDraft(KEY)]).toEqual([null, { revision: 4, entries, unsynced: true }])
  })

  it("un brouillon de Rails déjà parti ou plus ancien que le nôtre s'efface sans rien remplacer", async () => {
    const ours = JSON.stringify({ revision: 5, entries: [["answers[q1]", "la nôtre"]], unsynced: true })
    for (const [revision, unsynced] of [
      [4, true],
      [9, false],
    ]) {
      localStorage.setItem(KEY, ours)
      localStorage.setItem(RAILS_KEY, JSON.stringify({ revision, entries: [["answers[q1]", "Rails"]], unsynced }))
      replies.push(saved(5, true))
      expect((await open()).field.value).toBe("la nôtre")
      expect(localStorage.getItem(RAILS_KEY)).toBeNull()
    }
  })

  it("le brouillon d'un autre compte du téléphone n'est ni lu, ni touché", async () => {
    const theirs = JSON.stringify({ revision: 9, entries: [["answers[q1]", "celle d'un autre"]], unsynced: true })
    localStorage.setItem("lnclass:study-room:s1:78", theirs)
    const { field } = await open()
    expect([field.value, calls, localStorage.getItem("lnclass:study-room:s1:78")]).toEqual(["ancienne", [], theirs])
  })

  it("stockage plein : le brouillon de Rails garde sa place", async () => {
    const draft = JSON.stringify({ revision: 4, entries: [["answers[q1]", "écrite dans Rails"]], unsynced: true })
    localStorage.setItem(RAILS_KEY, draft)
    vi.spyOn(console, "warn").mockImplementation(() => {})
    const real = localStorage
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => real.getItem(key),
      removeItem: (key: string) => real.removeItem(key),
      setItem: (key: string, value: string) => {
        if (key === KEY) throw new DOMException("plein", "QuotaExceededError")
        real.setItem(key, value)
      },
    })
    await open()
    vi.stubGlobal("localStorage", real)
    expect(localStorage.getItem(RAILS_KEY)).toBe(draft)
  })

  it("un brouillon déjà reçu ou plus ancien ne remplace rien", async () => {
    localStorage.setItem(KEY, JSON.stringify({ revision: 1, entries: [["answers[q1]", "vieille"]], unsynced: true }))
    const { field } = await open()
    expect([field.value, calls]).toEqual(["ancienne", []])
  })

  it("le compte à rebours suit l'heure du serveur, et l'échéance ramène à la séance", async () => {
    replies.push(saved(2, true, 90))
    const { root, type } = await open({ remaining: 600 })
    const timer = () => one(root, "#study_room_timer").textContent
    expect(timer()).toBe("10 min 00 s")
    await type("nouvelle")
    await act(() => vi.advanceTimersByTimeAsync(1000))
    expect(timer()).toMatch(/^1 min (2|3)\d s$/)
    await act(() => vi.advanceTimersByTimeAsync(91_000))
    expect(assigned).toEqual([SESSION])
  })

  it("après deux secondes hors de la page, un rappel ; un lien du sujet n'est pas une sortie", async () => {
    const { root } = await open()
    const turn = async (state: "hidden" | "visible") => {
      vi.spyOn(document, "visibilityState", "get").mockReturnValue(state)
      await act(async () => document.dispatchEvent(new Event("visibilitychange")))
    }
    replies.push(saved(1, false), saved(1, false))
    const reminder = one(root, "#study_room_reminder")
    await turn("hidden")
    await act(() => vi.advanceTimersByTimeAsync(3000))
    await turn("visible")
    expect(reminder.hidden).toBe(false)
    await act(async () => one(reminder, "button").click())
    expect(reminder.hidden).toBe(true)

    const link = document.createElement("a")
    link.href = "#"
    one(root, "#study_room_q1").append(link)
    await act(async () => link.click())
    await turn("hidden")
    await act(() => vi.advanceTimersByTimeAsync(3000))
    await turn("visible")
    expect(reminder.hidden).toBe(true)
  })
})

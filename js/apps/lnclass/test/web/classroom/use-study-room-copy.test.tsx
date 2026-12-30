// @vitest-environment happy-dom
import { act } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { StudyRoomCopyModel } from "#contracts/classroom/study-room-copies.ts"
import { StudyRoomCopy } from "#web/screens/classroom/study-room-copies/show.tsx"
import { readDraft } from "#web/screens/classroom/use-study-room-copy.ts"
import { one } from "../communication/support.tsx"
import { railsCopyPage } from "./rails-copy-page.ts"
import { mountFor } from "./student-support.tsx"
import { question } from "./study-room-support.ts"

const TEXTS = {
  saved: "Réponse enregistrée",
  device: "Enregistré sur cet appareil. En attente de connexion.",
  rejected: "Cette réponse n’a pas pu être enregistrée. Recharge la page pour reprendre ta copie.",
}
/** La clé que la page de Rails pose pour cette séance et ce compte (study_room_copies/show.html.erb). */
const KEY = "lnclass:study-room:s1:77"
const SESSION = "/salle-de-revision/classe/c1/seances/s1"
/** `html` : une page, comme celle d'un autre serveur que le nôtre. */
type Reply = { status: number; body: unknown } | { status: number; html: string } | Error
/** Notre écran envoie du JSON, la page de Rails les champs du formulaire. */
const sent = (body: unknown): { revision: number; answers: unknown } => {
  if (!(body instanceof URLSearchParams)) return JSON.parse(String(body))
  const { revision, ...answers } = Object.fromEntries(body)
  return { revision: Number(revision), answers }
}
let calls: { url: string; revision: number; answers: unknown }[]
let replies: Reply[]
let assigned: string[]

beforeEach(() => {
  calls = []
  replies = []
  assigned = []
  localStorage.clear()
  vi.stubGlobal("fetch", async (url: string, { body }: RequestInit = {}) => {
    calls.push({ url, ...sent(body) })
    const reply = replies.shift()
    if (!reply) throw new TypeError("réponse non prévue")
    if (reply instanceof Error) throw reply
    if ("html" in reply) return new Response(reply.html, { status: reply.status, headers: { "Content-Type": "text/html; charset=utf-8" } })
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
    draftKey: KEY,
    ...given,
  }
  const root = await mountFor(<StudyRoomCopy copy={copy} />)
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

  it.each([
    [422, { status: "invalid" }],
    [404, { status: "not_found" }],
    [404, { error: "not_found" }],
  ])("refus définitif de notre serveur (%i, %o) : dit, plus à renvoyer, sans boucle", async (code, body) => {
    replies.push({ status: code, body })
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

  it("le brouillon d'un autre compte du téléphone n'est ni lu, ni touché", async () => {
    const theirs = JSON.stringify({ revision: 9, entries: [["answers[q1]", "celle d'un autre"]], unsynced: true })
    localStorage.setItem("lnclass:study-room:s1:78", theirs)
    const { field } = await open()
    expect([field.value, calls, localStorage.getItem("lnclass:study-room:s1:78")]).toEqual(["ancienne", [], theirs])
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

describe("la bascule et le retour à Rails", () => {
  const down: Reply = { status: 503, body: {} }
  const settle = (ms = 10) => act(() => vi.advanceTimersByTimeAsync(ms))
  /** Une saisie dans la page de Rails, que le serveur ne prend pas. */
  const typedInRails = async (text: string) => {
    replies.push(down)
    const page = railsCopyPage({ storageKey: KEY, revision: 1, answer: "ancienne" })
    page.type(text)
    await settle(700)
    page.close()
    calls = []
  }

  it("serveur en panne (503) : le brouillon de Rails revient ici et reste lisible par Rails", async () => {
    await typedInRails("écrite dans Rails")
    const kept = localStorage.getItem(KEY)
    replies.push(down)
    const { field, status } = await open()
    await settle()
    expect([field.value, status()]).toEqual(["écrite dans Rails", TEXTS.device])
    expect(calls).toMatchObject([{ revision: 2, answers: { q1: "écrite dans Rails", q2: "" } }])
    expect(localStorage.getItem(KEY)).toBe(kept)

    replies.push(saved(2, true))
    const page = railsCopyPage({ storageKey: KEY, revision: 1, answer: "ancienne" })
    await settle()
    page.close()
    expect([page.text(), page.status()]).toEqual(["écrite dans Rails", "enregistrée"])
  })

  it("serveur rétabli (200) : le brouillon de Rails part, et Rails ne le renvoie plus", async () => {
    await typedInRails("écrite dans Rails")
    replies.push(saved(2, true))
    const { status } = await open()
    await settle()
    expect(status()).toBe(TEXTS.saved)
    expect(readDraft(KEY)).toMatchObject({ revision: 2, unsynced: false })

    calls = []
    const page = railsCopyPage({ storageKey: KEY, revision: 2, answer: "la version du serveur" })
    await settle()
    page.close()
    expect([page.text(), calls]).toEqual(["la version du serveur", []])
  })

  it("une saisie faite ici et non partie revient dans la page de Rails, qui l'envoie", async () => {
    replies.push(down)
    const { type } = await open()
    await type("écrite dans Node")
    calls = []
    replies.push(saved(2, true))
    const page = railsCopyPage({ storageKey: KEY, revision: 1, answer: "ancienne" })
    await settle()
    page.close()
    expect([page.text(), page.status()]).toEqual(["écrite dans Node", "enregistrée"])
    expect(calls).toMatchObject([{ revision: 2, answers: { "answers[q1]": "écrite dans Node", "answers[q2]": "" } }])
    expect(readDraft(KEY)?.unsynced).toBe(false)
  })

  it.each<[string, Reply]>([
    ["404, page HTML", { status: 404, html: "<!doctype html><h1>Page introuvable</h1>" }],
    ["404, corps vide", { status: 404, body: null }],
    ["404, JSON de Rails", { status: 404, body: { status: 404, error: "Not Found" } }],
    ["422, JSON de Rails", { status: 422, body: { status: 422, error: "Unprocessable Content" } }],
    ["422, jeton refusé", { status: 422, html: "<!doctype html><h1>Demande refusée</h1>" }],
  ])("page restée ouverte au retour à Rails (%s) : la saisie reste à envoyer, et la page de Rails l'envoie", async (_title, reply) => {
    replies.push(reply)
    const { status, type } = await open()
    await type("écrite dans Node")
    expect(status()).toBe(TEXTS.device)
    expect(readDraft(KEY)).toMatchObject({ revision: 2, unsynced: true })

    calls = []
    replies.push(saved(2, true))
    const page = railsCopyPage({ storageKey: KEY, revision: 1, answer: "ancienne" })
    await settle()
    page.close()
    expect([page.text(), page.status()]).toEqual(["écrite dans Node", "enregistrée"])
    expect(calls).toMatchObject([{ revision: 2, answers: { "answers[q1]": "écrite dans Node", "answers[q2]": "" } }])
    expect(readDraft(KEY)?.unsynced).toBe(false)
  })
})

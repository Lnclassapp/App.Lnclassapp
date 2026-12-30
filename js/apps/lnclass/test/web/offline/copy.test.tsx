// @vitest-environment happy-dom
import { gradeCopy, type QuestionResult } from "@lnclass/grader"
import { act } from "react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { PlayQuestion } from "#contracts/assessment/exercise-sessions.ts"
import type { OfflineSheetModel } from "#contracts/assessment/offline-copies.ts"
import type { OfflinePackQuestion } from "#contracts/assessment/offline-packs.ts"
import { OfflineCopyNew } from "#web/screens/assessment/offline-copies/new.tsx"
import * as store from "#web/screens/offline/store.ts"
import { QUEUE_EVENT } from "#web/screens/offline/sync.ts"
import { answersOf, resultRows, resumeAt, solutionText } from "#web/screens/offline/use-copy.ts"
import { mount, one, render, texts } from "../communication/support.tsx"
import { copy, type FakeDatabases, freshPhone, KEY, pack, quiet, setOnline, settle } from "./support.ts"

// La figure a ses propres tests.
vi.mock("#web/components/figure.tsx", () => ({ Figure: () => <figure /> }))
vi.mock("@lnclass/grader", async (original) => {
  const real = await original<typeof import("@lnclass/grader")>()
  return { ...real, gradeCopy: vi.fn(real.gradeCopy) }
})

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const MINUTE = 60_000

type Answer = OfflinePackQuestion["answers"][number]
const answer = (position: number, content: string, extra: Partial<Answer> = {}): Answer => ({
  position,
  content,
  match_content: null,
  correct: false,
  blank: 0,
  ...extra,
})
const question = (attributes: Partial<OfflinePackQuestion>): OfflinePackQuestion => ({
  id: 1,
  kind: "choice",
  question_type: "single_choice",
  content: "Capitale ?",
  explanation: "Abidjan est la capitale économique.",
  points: "1.0",
  unit: null,
  numeric_tolerance: null,
  answers: [answer(1, "Abidjan", { correct: true }), answer(2, "Dakar")],
  display: [1, 0],
  ...attributes,
})
const WRITTEN = question({
  id: 2,
  kind: "written",
  question_type: "written",
  content: "Explique",
  explanation: "Corrigé type",
  answers: [],
})
const PACK = pack("ex1", { questions: [question({}), WRITTEN] })

const play = (number: number, attributes: Partial<PlayQuestion>): PlayQuestion => ({
  number,
  kind: "choice",
  content: "Capitale ?",
  answers: [],
  items: [],
  prompts: [],
  image: null,
  unit: null,
  starter: null,
  blanks: 1,
  expectedCount: null,
  counted: true,
  ...attributes,
})
const CHOICES = ["Dakar", "Abidjan"].map((content, index) => ({ index, content, blank: 0 }))
const SHEET: OfflineSheetModel = {
  exercisePublicId: "ex1",
  exerciseTitle: "La méiose",
  statement: "Un sujet.",
  statementBlocks: [],
  figure: null,
  questions: [play(1, { answers: CHOICES, expectedCount: 1 }), play(2, { kind: "written", content: "Explique", counted: false })],
}

let databases: FakeDatabases
beforeEach(() => {
  vi.restoreAllMocks()
  ;({ databases } = freshPhone())
  setOnline(false)
  vi.spyOn(HTMLElement.prototype, "scrollIntoView").mockImplementation(() => {})
})
const open = async (sheet = SHEET) => {
  const page = await mount(<OfflineCopyNew {...sheet} />)
  await act(settle)
  return page
}
/** Coche Abidjan (l'indice d'affichage 1) et écrit une réponse libre. */
const fill = (page: HTMLElement) =>
  act(async () => {
    one<HTMLInputElement>(page, 'input[value="1"]').click()
    one<HTMLTextAreaElement>(page, "textarea").value = "Mon texte"
  })
const submit = (page: HTMLElement, times = 1) =>
  act(async () => {
    const form = one<HTMLFormElement>(page, "#copy-form")
    for (let turn = 0; turn < times; turn += 1) form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }))
    await settle()
  })
/** Nos messages : React en écrit un autre, la feuille de style étant vide dans un test. */
const ours = (lines: unknown[][]) => lines.filter(([text]) => String(text).startsWith("copie hors ligne")).length
const copies = () => store.listCopies(KEY)
const isHidden = (page: HTMLElement, selector: string) => one(page, selector).hidden

describe("la feuille", () => {
  it("au serveur : sujet, questions, formulaire sans adresse, pied, retour ; ni indice ni résultat", async () => {
    const page = await render(<OfflineCopyNew {...SHEET} />)
    expect(one(page, "#copy-statement").textContent).toContain("Un sujet.")
    expect(one(page, "#copy-form").hasAttribute("action")).toBe(false)
    expect(texts(page, "#copy-form legend span:last-child")).toEqual(["Capitale ?", "Explique"])
    expect([...page.querySelectorAll<HTMLInputElement>("#copy-form input")].map(({ name, value }) => [name, value])).toEqual([
      ["copy[answers][1][display_order][]", "0"],
      ["copy[answers][1][display_order][]", "1"],
    ])
    expect(page.querySelector('a[href="/exercises/ex1"]')).not.toBeNull()
    expect(texts(page, "#copy-form button")).toEqual(["Vérifier ma copie"])
    expect(page.querySelector("#offline_result, input[checked]")).toBeNull()
    expect([isHidden(page, "#offline-copy-not-saved"), isHidden(page, "#offline-copy-result-failed")]).toEqual([true, true])
  })

  it("« n/T répondues » suit la saisie des seules questions comptées", async () => {
    const page = await open({
      ...SHEET,
      questions: [
        play(1, { answers: CHOICES, expectedCount: 1 }),
        play(2, { answers: CHOICES, expectedCount: 2 }),
        play(3, { kind: "numeric", content: "Mesure ?" }),
        play(4, { kind: "written", counted: false }),
      ],
    })
    const counter = () => one(page, "#copy-counter").textContent
    const tick = (selector: string) => act(async () => one<HTMLInputElement>(page, selector).click())
    expect(counter()).toMatch(/^0\/3 /)
    await tick('#question-1 input[value="1"]')
    await tick('#question-2 input[value="0"]')
    expect(counter()).toMatch(/^1\/3 /)
    await tick('#question-2 input[value="1"]')
    expect(counter()).toMatch(/^2\/3 /)
    const type = (value: string) =>
      act(async () => {
        const field = one<HTMLInputElement>(page, "#question-3 input")
        field.value = value
        field.dispatchEvent(new Event("input", { bubbles: true }))
      })
    await type("  ")
    expect(counter()).toMatch(/^2\/3 /)
    await type(" 4,8 ")
    expect(counter()).toMatch(/^3\/3 /)
  })

  it("answersOf : les noms de champs de la copie en ligne ; une question sans rien de coché n'a pas de réponse", () => {
    const form = document.createElement("form")
    const field = (name: string, value: string, type = "text") => {
      const input = Object.assign(document.createElement("input"), { type, name, value })
      form.append(input)
      return input
    }
    for (const value of ["2", "0"]) field("copy[answers][5][display_order][]", value)
    field("copy[answers][6][response_text]", "x")
    field("copy[answers][7][blanks][0]", "a")
    field("copy[answers][7][blanks][1]", "")
    field("autre", "abc")
    field("copy[answers][8][display_order][]", "1", "radio")
    expect(answersOf(form)).toEqual({
      5: { display_order: ["2", "0"] },
      6: { response_text: "x" },
      7: { blanks: { 0: "a", 1: "" } },
    })
  })
})

describe("rendre la copie", () => {
  it("rangée en file : UUID v4, heures de l'appareil, réponses, note provisoire et jeton ; la note prend la place de la feuille", async () => {
    await store.putPack(KEY, PACK)
    const opening = Date.now()
    const page = await open()
    await fill(page)
    await submit(page)

    const [kept] = await copies()
    expect(kept).toMatchObject({
      status: "pending",
      exercise_public_id: "ex1",
      pack_token: "tok",
      provisional_percent: 100,
      earns_grade: true,
    })
    expect(kept?.client_copy_id).toMatch(UUID_V4)
    expect(kept?.answers).toEqual({ 1: { display_order: [1] }, 2: { response_text: "Mon texte" } })
    expect(Object.keys(kept ?? {})).not.toContain("score")
    // L'heure de début est celle de l'ouverture, pas celle du rendu.
    const [started, submitted] = [Date.parse(kept?.started_at ?? ""), Date.parse(kept?.submitted_at ?? "")]
    expect(started).toBeGreaterThanOrEqual(opening)
    expect(submitted - started).toBeGreaterThanOrEqual(15)

    expect(page.querySelector("#copy-form")).toBeNull()
    expect(one(page, "#offline_result p.text-4xl").textContent).toBe("20/20")
    expect(document.activeElement?.id).toBe("offline_result_title")
    const [first, second] = [...page.querySelectorAll("#offline_result li")].map((row) => row.textContent)
    expect(first).toContain("Abidjan est la capitale économique.")
    expect(first).toContain("Bonne réponse")
    expect(second).toContain("Corrigé type")
    expect(second).not.toContain("Bonne réponse")
  })

  it("un paquet reçu de Rails, aux identifiants de questions, se corrige pareil", async () => {
    await store.putPack(KEY, { ...PACK, questions: [question({ id: 1101 }), { ...WRITTEN, id: 1102 }] })
    const page = await open()
    await fill(page)
    await submit(page)
    expect((await copies())[0]).toMatchObject({ provisional_percent: 100, answers: { 1: { display_order: [1] } } })
  })

  it("deux appuis sans attendre : une seule copie ; deux copies ont deux identifiants", async () => {
    await store.putPack(KEY, PACK)
    await submit(await open(), 2)
    expect(await copies()).toHaveLength(1)
    await submit(await open())
    expect(new Set((await copies()).map((one) => one.client_copy_id)).size).toBe(2)
  })

  it("« Provisoire » tant que la copie attend ; envoyée, la note du serveur la remplace ; refusée, elle reste provisoire", async () => {
    await store.putPack(KEY, PACK)
    const page = await open()
    await fill(page)
    await submit(page)
    const told = () =>
      ["span.text-warning", "p.text-4xl", "p[role=status]"].map(
        (selector) => page.querySelector(`#offline_result ${selector}`)?.textContent,
      )
    const waiting = ["Provisoire", "20/20", "Note calculée sur ton téléphone. Elle sera confirmée à l'envoi."]
    expect(told()).toEqual(waiting)
    const answered = async (changes: Parameters<typeof store.updateCopy>[2]) => {
      const [kept] = await copies()
      await store.updateCopy(KEY, kept?.client_copy_id ?? "", changes)
      await act(async () => {
        window.dispatchEvent(new CustomEvent(QUEUE_EVENT))
        await settle()
      })
    }
    await answered({ status: "rejected", reason: "stale" })
    expect(told()).toEqual(waiting)
    await answered({ status: "synced", server_percent: 75 })
    expect(told()).toEqual([undefined, "15/20", "Copie envoyée · 15/20"])
    // C'est l'accueil qui la retire du téléphone, après l'avoir dite.
    expect(await copies()).toHaveLength(1)
  })

  it("presque vide et sous 10/20 : « À refaire », sans note, avant comme après l'envoi", async () => {
    await store.putPack(KEY, pack("ex1", { questions: [question({}), WRITTEN, { ...WRITTEN, id: 3 }] }))
    const page = await open()
    await submit(page)
    const note = () => one(page, "#offline_result p.text-4xl").textContent
    expect(note()).toBe("À refaire")
    const [kept] = await copies()
    expect(kept).toMatchObject({ provisional_percent: 0, earns_grade: false })
    await store.updateCopy(KEY, kept?.client_copy_id ?? "", { status: "synced", server_percent: 0 })
    await act(async () => {
      window.dispatchEvent(new CustomEvent(QUEUE_EVENT))
      await settle()
    })
    expect(note()).toBe("À refaire")
    expect(one(page, "#offline_result p[role=status]").textContent).toBe("Copie envoyée · À refaire")
  })

  it("réseau revenu pendant la copie : elle part aussitôt, une seule fois", async () => {
    await store.putPack(KEY, PACK)
    const page = await open()
    await fill(page)
    setOnline(true)
    const sent: string[] = []
    vi.stubGlobal("fetch", async (url: string, { body }: RequestInit) => {
      sent.push(url)
      const [one] = JSON.parse(String(body)).copies
      return Response.json({ results: [{ client_copy_id: one.client_copy_id, status: "synced", percent: 100, url: "/r" }] })
    })
    await submit(page, 2)
    await act(settle)
    expect(sent).toEqual(["/api/offline_copies"])
    expect(one(page, "#offline_result p[role=status]").textContent).toBe("Copie envoyée · 20/20")
  })

  it("stockage plein : rien de rangé, le message, les réponses restent ; un nouvel essai passe", async () => {
    const errors = quiet("error")
    await store.putPack(KEY, PACK)
    const page = await open()
    await fill(page)
    databases.failNextPut = new DOMException("plein", "QuotaExceededError")
    await submit(page)
    expect([await copies(), ours(errors)]).toEqual([[], 1])
    expect(isHidden(page, "#offline-copy-not-saved")).toBe(false)
    expect(one<HTMLTextAreaElement>(page, "textarea").value).toBe("Mon texte")
    expect(one<HTMLButtonElement>(page, "#copy-form button").disabled).toBe(false)

    await submit(page)
    expect(await copies()).toHaveLength(1)
    expect(page.querySelector("#offline_result")).not.toBeNull()
  })

  it.each<[string, () => Promise<unknown>]>([
    [
      "base indisponible",
      async () => {
        await store.putPack(KEY, PACK)
        databases.failOpen = new Error("refusé")
      },
    ],
    ["paquet absent, purgé ou expiré", async () => {}],
  ])("%s : le message, aucune note", async (_, prepare) => {
    quiet("error")
    quiet("warn")
    await prepare()
    const page = await open()
    await submit(page)
    expect(isHidden(page, "#offline-copy-not-saved")).toBe(false)
    expect(page.querySelector("#offline_result")).toBeNull()
    databases.failOpen = null
    expect(await copies()).toEqual([])
  })

  it("note impossible à afficher : copie gardée, message neutre, bouton retiré", async () => {
    const errors = quiet("error")
    await store.putPack(KEY, PACK)
    vi.mocked(gradeCopy).mockImplementationOnce(() => ({ percent: 0, results: [], answers: {} }))
    const page = await open()
    await submit(page)
    expect([(await copies()).length, ours(errors)]).toEqual([1, 1])
    expect(isHidden(page, "#offline-copy-result-failed")).toBe(false)
    expect(page.querySelector("#copy-form button, #offline_result")).toBeNull()
  })
})

describe("la pause de trois copies", () => {
  it("resumeAt : trois copies à moins de 30 minutes d'écart, puis 30 minutes de pause", () => {
    const start = 1_000_000_000
    const at = (...minutes: number[]) => minutes.map((minute) => start + minute * MINUTE)
    expect(resumeAt(at(0, 10, 20), start + 25 * MINUTE)).toBe(start + 50 * MINUTE)
    expect(resumeAt(at(0, 10, 20), start + 51 * MINUTE)).toBeNull()
    expect(resumeAt(at(10, 20), start + 25 * MINUTE)).toBeNull()
    expect(resumeAt(at(0, 40, 50), start + 55 * MINUTE)).toBeNull()
    expect(resumeAt(at(20, 0, 10, -120), start + 25 * MINUTE)).toBe(start + 50 * MINUTE)
  })

  it("affichée à l'ouverture, à l'heure du téléphone ; une copie rejetée ou d'un autre exercice ne compte pas", async () => {
    const now = Date.now()
    const queue = (id: string, minutes: number, extra = {}) =>
      store.putCopy(KEY, copy(id, { submitted_at: new Date(now - minutes * MINUTE).toISOString(), ...extra }))
    await queue("c1", 20)
    await queue("c2", 10)
    await queue("c3", 2, { exercise_public_id: "autre" })
    await queue("c4", 2)
    await store.updateCopy(KEY, "c4", { status: "rejected" })
    expect((await open()).querySelector("#exercise_paused")).toBeNull()

    await queue("c5", 1)
    const page = await open()
    const resume = new Date(now + 29 * MINUTE)
    const time = [resume.getHours(), resume.getMinutes()].map((part) => String(part).padStart(2, "0")).join(" h ")
    expect(one(page, "#exercise_paused").textContent).toContain(time)
    expect(page.querySelector("#copy-form ol, #copy-form button")).toBeNull()
  })

  it("une base illisible ne bloque pas la copie : le serveur rejoue la pause", async () => {
    const warnings = quiet("warn")
    databases.failOpen = new Error("refusé")
    const page = await open()
    expect([page.querySelector("#exercise_paused"), warnings.length]).toEqual([null, 1])
  })
})

describe("le résultat", () => {
  it.each<[string, Partial<OfflinePackQuestion>, string]>([
    ["choice", { answers: [answer(1, "A", { correct: true }), answer(2, "B"), answer(3, "C", { correct: true })] }, "A ; C"],
    [
      "select",
      {
        answers: [
          answer(1, "a", { correct: true }),
          answer(2, "b"),
          answer(3, "c", { blank: 1 }),
          answer(4, "d", { blank: 1, correct: true }),
        ],
      },
      "a ; d",
    ],
    ["fill_blank", { answers: [answer(1, "Abidjan"), answer(2, "Abidjan (CI)")] }, "Abidjan / Abidjan (CI)"],
    ["numeric", { unit: "cm", answers: [answer(1, "4.8")] }, "4.8 cm"],
    ["ordering", { answers: [answer(2, "Deux"), answer(1, "Un")] }, "Un → Deux"],
    ["matching", { answers: [answer(1, "L1", { match_content: "R1" }), answer(2, "L2", { match_content: "R2" })] }, "L1 → R1 ; L2 → R2"],
    ["written", { answers: [] }, ""],
  ])("solutionText %s", (kind, attributes, expected) => {
    expect(solutionText(question({ kind: kind as OfflinePackQuestion["kind"], ...attributes }))).toBe(expected)
  })

  it("les formules de l'énoncé, de la réponse et de l'explication sont dessinées", async () => {
    const formulas = question({ content: "Calcule $2 + 2$", explanation: "Car $1 < 2$", answers: [answer(1, "$4$", { correct: true })] })
    await store.putPack(KEY, pack("ex1", { questions: [formulas] }))
    const page = await open({ ...SHEET, questions: [play(1, { answers: CHOICES })] })
    await submit(page)
    await vi.waitFor(async () => {
      await act(settle)
      expect(page.querySelectorAll("#offline_result li p .katex")).toHaveLength(3)
    })
  })

  it("resultRows : verdict, énoncé, bonne réponse des seules questions notées, explication", () => {
    const verdicts = (...all: QuestionResult["verdict"][]) =>
      ({ results: all.map((verdict) => ({ verdict })) }) as Parameters<typeof resultRows>[1]
    expect(resultRows(PACK, verdicts("correct", "unscored"))).toEqual([
      { verdict: "correct", content: "Capitale ?", solution: "Abidjan", explanation: "Abidjan est la capitale économique." },
      { verdict: "unscored", content: "Explique", solution: "", explanation: "Corrigé type" },
    ])
    expect(() => resultRows(PACK, verdicts("correct"))).toThrow("question sans verdict")
  })
})

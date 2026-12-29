// @vitest-environment happy-dom
import { act, StrictMode, useEffect, useState } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { FillExercise, FillQuestion } from "#contracts/catalog/sheets.ts"
import checks from "#i18n/generated/assessment/sheet_checks.ts"
import { scope } from "#i18n/index.ts"
import { Sheet } from "#web/screens/catalog/courses/sheets/sheet.tsx"
import { mount, one, press, stubApi, texts } from "../communication/support.tsx"

vi.mock("#web/components/figure.tsx", () => ({ Figure: () => null }))
vi.mock("#web/screens/catalog/content-status-helper.ts", () => ({ ContentStatusMenu: () => null }))

const t = scope(checks, "assessment.sheet_checks")
const PATH = "/courses/thales/feuilles/sujet-1/remplir"
const CHECK = "POST /api/exercises/exo1/sheet_check"
beforeEach(() => window.history.replaceState(null, "", PATH))
afterEach(() => {
  localStorage.clear()
  vi.unstubAllGlobals()
  vi.stubGlobal("__ASSETS_VERSION__", "test")
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  vi.restoreAllMocks()
})

const question = (number: number, attributes: Partial<FillQuestion> = {}): FillQuestion => ({
  number,
  kind: "calculation",
  content: `Calcule ${number}.`,
  unit: null,
  expected: null,
  choices: [],
  play: null,
  image: null,
  hint: null,
  response: null,
  verdict: null,
  ...attributes,
})
const mcq = (number: number, attributes: Partial<FillQuestion> = {}) =>
  question(number, {
    kind: "mcq",
    choices: ["Un", "Deux", "Trois"].map((content, index) => ({ index, letter: "ABC".charAt(index), content, picked: false })),
    ...attributes,
  })
/** Un choix, un choix à deux réponses et un calcul. */
const exercise = (publicId: string, attributes: Partial<FillExercise> = {}): FillExercise => ({
  publicId,
  number: 1,
  statement: "Énoncé.",
  statementBlocks: null,
  figure: null,
  hint: "Relis l'énoncé.",
  questions: [mcq(1), mcq(2, { expected: 2 }), question(3)],
  copy: null,
  due: false,
  ...attributes,
})
const corrected = (sessionPublicId: string): Partial<FillExercise> => ({
  copy: { sessionPublicId, passed: false },
  questions: [
    mcq(1, { choices: mcq(1).choices.map((choice) => ({ ...choice, picked: choice.index === 1 })), verdict: "wrong" }),
    mcq(2, { expected: 2, verdict: "empty" }),
    question(3, { response: "12", verdict: "correct" }),
  ],
})

type Given = { owner?: string; redo?: string | null }
const sheet = (exercises: FillExercise[], { owner = "eleve", redo = null }: Given = {}) => (
  <Sheet
    kind="devoirs"
    number={1}
    material="Mathématiques"
    headerLeft=""
    headerRight=""
    title="Thalès"
    exercises={exercises}
    footer=""
    resetLabel="Recommencer ce sujet"
    sheetId="sujet-1"
    owner={owner}
    redoExercise={redo}
  />
)
const open = async (exercises: FillExercise[], given?: Given) => mount(sheet(exercises, given), { path: PATH })

/** La page que le serveur relit : reread.with(…) lui donne ses nouveaux exercices. */
const reread = { with: (_: FillExercise[]): void => undefined }
function RereadPage() {
  const [exercises, setExercises] = useState([exercise("exo1"), exercise("exo2")])
  useEffect(() => {
    reread.with = setExercises
  }, [])
  return sheet(exercises)
}

const choice = (root: ParentNode, number: number, index: number, id = "exo1") => {
  const found = root.querySelectorAll<HTMLElement>(`#sheet-exercise-${id} .ps-choices`)[number - 1]?.querySelectorAll("button")[index]
  if (!found) throw new Error(`pas de proposition ${number}#${index}`)
  return found
}
const picked = (root: ParentNode, id = "exo1") =>
  [...root.querySelectorAll<HTMLInputElement>(`#sheet-exercise-${id} .ps-choices input:not(:disabled)`)].map(
    ({ name, value }) => `${name.replace(/\D/g, "")}#${value}`,
  )
const field = (root: ParentNode, id = "exo1") => one<HTMLInputElement>(root, `#q${id}-3-response_text`)
const typeIn = (input: HTMLInputElement, value: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value)
    input.dispatchEvent(new Event("input", { bubbles: true }))
  })
const button = (root: ParentNode, label: string, id = "exo1") => {
  const found = [...root.querySelectorAll<HTMLElement>(`#sheet-exercise-${id} .ps-actions button`)].find(
    (node) => node.textContent === label,
  )
  if (!found) throw new Error(`pas de bouton ${label}`)
  return found
}
const keyOf = (id: string, owner = "eleve") => `lnclass-prepare-${owner}-${id}`
const kept = (id = "exo1", owner = "eleve"): unknown => JSON.parse(localStorage.getItem(keyOf(id, owner)) ?? "null")
const keep = (value: object, id = "exo1") => localStorage.setItem(keyOf(id), JSON.stringify(value))

describe("répondre", () => {
  it("une seule réponse : la dernière cochée ; deux réponses : chacune se coche et se décoche ; seules les cochées partent", async () => {
    const root = await open([exercise("exo1")])
    await press(choice(root, 1, 0))
    await press(choice(root, 1, 2))
    await press(choice(root, 2, 0))
    await press(choice(root, 2, 1))
    await press(choice(root, 2, 0))
    expect(picked(root)).toEqual(["1#2", "2#1"])
    expect(choice(root, 1, 2).getAttribute("aria-checked")).toBe("true")
    await typeIn(field(root), "4,5")
    expect(field(root).classList.contains("ps-input--filled")).toBe(true)
    expect(kept()).toEqual({ c: ["1#2", "2#1"], t: { 3: "4,5" } })
  })

  it("le brouillon revient à l'ouverture, au même élève seulement", async () => {
    keep({ c: ["1#1"], t: { 3: "7" } })
    const root = await open([exercise("exo1"), exercise("exo2")])
    expect([picked(root), field(root).value, picked(root, "exo2")]).toEqual([["1#1"], "7", []])
    const other = await open([exercise("exo1")], { owner: "autre" })
    expect([picked(other), field(other).value]).toEqual([[], ""])
  })

  it("« Indice » montre puis cache l'encadré", async () => {
    const root = await open([exercise("exo1")])
    const hint = one(root, "#hint-exo1")
    expect(hint.hidden).toBe(true)
    await press(button(root, "Indice"))
    expect(hint.hidden).toBe(false)
    await press(one(root, ".ps-btn--hint[aria-expanded=true]"))
    expect(hint.hidden).toBe(true)
  })

  it("brouillon abîmé ou stockage refusé : la feuille reste utilisable", async () => {
    localStorage.setItem(keyOf("exo1"), "{pas du json")
    keep({ c: "x", t: [1], redone: 3 }, "exo2")
    expect(picked(await open([exercise("exo1"), exercise("exo2")]))).toEqual([])

    const refused = () => {
      throw new DOMException("refusé", "SecurityError")
    }
    vi.stubGlobal("localStorage", { getItem: refused, setItem: refused, removeItem: refused, clear: () => undefined })
    const root = await open([exercise("exo1")])
    await press(choice(root, 1, 0))
    expect(picked(root)).toEqual(["1#0"])
  })
})

describe("un exercice corrigé", () => {
  it("montre la copie, figée ; un brouillon plus ancien s'efface", async () => {
    keep({ c: ["1#0"], t: { 3: "9" } })
    const root = await open([exercise("exo1", corrected("ses1"))])
    expect([picked(root), field(root).value, field(root).readOnly]).toEqual([["1#1"], "12", true])
    expect(texts(root, ".ps-verdict")).toHaveLength(3)
    expect(one(root, "a.ps-btn--redo").getAttribute("href")).toBe("/sessions/ses1/result?return_to=sheet&sheet=sujet-1")
    await press(choice(root, 1, 0))
    expect([picked(root), kept()]).toEqual([["1#1"], null])
  })

  it("« Refaire l'exercice » : à blanc, et encore à blanc au rechargement avec ce que l'élève a écrit depuis", async () => {
    const exercises = [exercise("exo1", corrected("ses1"))]
    const root = await open(exercises)
    await press(button(root, "Refaire l'exercice"))
    expect([picked(root), field(root).value, field(root).readOnly, texts(root, ".ps-verdict")]).toEqual([[], "", false, []])
    expect([one(root, ".ps-status").hidden, kept()]).toEqual([true, { redone: "ses1" }])
    await press(choice(root, 1, 2))
    expect(kept()).toEqual({ redone: "ses1", c: ["1#2"], t: {} })
    expect(picked(await open(exercises))).toEqual(["1#2"])
  })

  it("une copie plus récente que la remise à blanc l'emporte", async () => {
    keep({ redone: "ses1", c: ["1#2"] })
    expect(picked(await open([exercise("exo1", corrected("ses2"))]))).toEqual(["1#1"])
    expect(kept()).toBeNull()
  })

  it("« Recommencer ce sujet » : tous les exercices", async () => {
    keep({ c: ["1#0"] }, "exo2")
    const root = await open([exercise("exo1", corrected("ses1")), exercise("exo2")])
    await press(one(root, ".ps-footer button"))
    expect([picked(root), picked(root, "exo2")]).toEqual([[], []])
    expect([kept(), kept("exo2")]).toEqual([{ redone: "ses1" }, null])
  })

  it("`redo` de l'adresse : l'exercice à blanc, puis l'adresse nettoyée, son ancre gardée", async () => {
    window.history.replaceState(null, "", `${PATH}?redo=exo1&x=1#sheet-exercise-exo1`)
    keep({ c: ["1#0"] }, "exo2")
    const exercises = [exercise("exo1", corrected("ses1")), exercise("exo2")]
    const root = await open(exercises, { redo: "exo1" })
    expect([picked(root), kept(), picked(root, "exo2")]).toEqual([[], { redone: "ses1" }, ["1#0"]])
    expect(window.location.href).toMatch(/\/remplir\?x=1#sheet-exercise-exo1$/)
  })

  it("page relue après une vérification : la copie nouvelle s'affiche, l'autre exercice garde ce que l'élève écrit", async () => {
    const root = await mount(
      <StrictMode>
        <RereadPage />
      </StrictMode>,
      { path: PATH },
    )
    await press(choice(root, 1, 0))
    await press(choice(root, 1, 2, "exo2"))
    await act(async () => reread.with([exercise("exo1", corrected("ses1")), exercise("exo2")]))
    expect([picked(root), picked(root, "exo2")]).toEqual([["1#1"], ["1#2"]])
    expect([kept(), kept("exo2")]).toEqual([null, { c: ["1#2"], t: {} }])
  })
})

describe("une vérification refusée se dit dans l'exercice", () => {
  const refuse = async (body: object, status = 422) => {
    const calls = stubApi({ [CHECK]: { status, body: { errors: {}, resumeAt: null, lines: [], ...body } } })
    const root = await open([exercise("exo1")])
    await press(choice(root, 1, 0))
    await press(button(root, "Vérifier ma réponse"))
    expect(calls).toEqual([CHECK])
    // Les réponses restent, l'élève peut réessayer.
    expect(picked(root)).toEqual(["1#0"])
    return one(root, "#sheet-exercise-exo1 #sheet-error-exo1[role=alert]")
  }

  it("en pause : l'heure de reprise", async () => {
    const error = await refuse({ code: "paused", resumeAt: "2026-10-12T14:30:00.000Z" })
    expect(error.textContent).toBe(t(".errors.paused", { time: "14 h 30" }))
  })

  it("copie invalide : une ligne par question", async () => {
    const error = await refuse({ code: "invalid_copy", lines: ["Question 1 : trop long.", "Question 3 : illisible."] })
    expect(error.innerHTML).toBe("Question 1 : trop long.<br>Question 3 : illisible.")
  })

  it("devoir à rendre : le lien vers « Ma classe »", async () => {
    const error = await refuse({ code: "assigned_pending" })
    expect(one(error, "a").getAttribute("href")).toBe("/students/classroom")
  })

  it("réseau coupé : la copie n'est pas partie", async () => {
    vi.stubGlobal("fetch", () => Promise.reject(new TypeError("réseau coupé")))
    const root = await open([exercise("exo1")])
    await press(button(root, "Vérifier ma réponse"))
    expect(one(root, "#sheet-error-exo1").textContent).toBe(t(".errors.failed"))
  })
})

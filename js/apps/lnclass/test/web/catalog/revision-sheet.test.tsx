// @vitest-environment happy-dom
import { useState } from "react"
import { afterEach, expect, it, vi } from "vitest"
import courses from "#i18n/generated/catalog/courses.ts"
import revisionSheets from "#i18n/generated/catalog/revision_sheets.ts"
import { scope } from "#i18n/index.ts"
import { RevisionSheet } from "#web/screens/catalog/courses/revision-sheet.tsx"
import { RevisionSheetsIndex } from "#web/screens/catalog/revision-sheets/index.tsx"
import { Sheet } from "#web/screens/catalog/revision-sheets/sheet.tsx"
import { EXPLANATION, questions, select } from "../../server/api/catalog/practice-questions.ts"
import { mount, one, press, render, texts } from "../communication/support.tsx"
import { FIGURE_DESCRIPTION, lesson, type NotionInput, words } from "./revision-support.ts"

const t = scope(courses, "catalog.courses.show")
const ts = scope(revisionSheets, "catalog.revision_sheets.sheet")
const tp = scope(revisionSheets, "catalog.revision_sheets.practice")
const ti = scope(revisionSheets, "catalog.revision_sheets.index")
const LABELS = ".sheet-box-label, .sheet-card-title"
const REST = "[data-rest]"
const simplify: NotionInput = { slug: "simplifier", name: "Simplifier une racine carrée" }
const second: NotionInput = { slug: "seconde", name: "Seconde notion" }
const long: NotionInput = { slug: "longue", name: "Notion longue", sheet: { remember: words(60) } }
const show = (notions: NotionInput[], options?: Parameters<typeof lesson>[1]) =>
  render(<RevisionSheet revision={lesson(notions, options)} />)

afterEach(() => {
  window.location.hash = ""
})

it("CA-12 — chaque notion montre ses quatre blocs dans l'ordre, sur le cahier, au thème de la leçon", async () => {
  const root = await show([{ ...simplify, figure: true }, second])
  one(root, ".sheet-screen[data-sheet-theme='teal'][data-seyes='true'][data-embedded='true'] article.sheet-page")
  expect(texts(root, ".sheet-eyebrow span")).toEqual(["Mathématiques · 3ème", ts(".eyebrow")])
  expect(texts(root, "h3.sheet-h1, p.sheet-intro, footer.sheet-page-footer")).toEqual([
    "Racines carrées",
    "Calculer et simplifier",
    "Racines carrées",
  ])
  expect(texts(root, "h4.sheet-h2")).toEqual(["1. Simplifier une racine carrée", "2. Seconde notion"])
  const section = one(root, "section#notion-simplifier[aria-labelledby='notion-simplifier-title']")
  expect(texts(section, LABELS)).toEqual([ts(".remember"), ts(".method"), ts(".example"), ts(".pitfall")])
  // CA-13 : la figure est entre la méthode et l'exemple, sa description dans la page.
  expect([...section.children].map((node) => node.getAttribute("data-tone") ?? node.tagName.toLowerCase())).toEqual([
    "h4",
    "remember",
    "method",
    "figure",
    "div",
    "pitfall",
  ])
  expect(one(section, "figure.sheet-figure figcaption").textContent).toBe(FIGURE_DESCRIPTION)
})

it("CA-12 — les étapes sont numérotées, celles de l'exemple portent le numéro de l'étape appliquée", async () => {
  const root = await show([simplify])
  const numbers = [1, 2, 3].map((number) => ts(".step", { number }))
  expect(texts(root, ".sheet-box[data-tone='method'] ol.sheet-steps > li > .sr-only")).toEqual(numbers)
  expect(texts(root, ".sheet-card ol.sheet-steps[data-applies='method'] > li > .sr-only")).toEqual(numbers)
  expect(one(root, ".sheet-card p.sheet-text").textContent).toMatch(/Simplifier/)
  expect(one(root, ".sheet-box[data-tone='remember'] .sheet-text").textContent).toMatch(/Pour \$a/)
})

it("le texte d'une notion est échappé, le lexique ne laisse que le mot", async () => {
  const root = await show([{ ...simplify, sheet: { pitfall: "<script>alert(1)</script> et [[cle|mot]] **gras**" } }])
  const pitfall = one(root, ".sheet-box[data-tone='pitfall'] .sheet-text")
  expect([pitfall.innerHTML, texts(pitfall, "b")]).toEqual(["&lt;script&gt;alert(1)&lt;/script&gt; et mot <b>gras</b>", ["gras"]])
})

it("CA-12 — une longue fiche est coupée au bloc qui atteint 50 mots, tout est dans le HTML, rien n'y est masqué", async () => {
  const root = await show([long, second])
  expect([...root.querySelectorAll(REST)].map((node) => node.id || node.getAttribute("data-tone") || node.className)).toEqual([
    "method",
    "sheet-card",
    "pitfall",
    "notion-seconde",
  ])
  expect(root.querySelector("section.sheet-section[hidden], section.sheet-section [hidden]")).toBeNull()
  const button = one(root, "button[aria-expanded='false'][hidden]")
  expect(button.textContent).toBe(t(".revision_more"))
  one(root, ".revision-fade[hidden]")
  expect(one(root, "p.sr-only[aria-live='polite']").textContent).toBe("")
})

it("CA-10 — la coupe tombe avant « Je m'entraîne » : tout le bloc est dans la suite", async () => {
  const root = await show([{ ...long, practice: [questions.numeric] }])
  expect(root.querySelectorAll(`[data-tone=practice]${REST}`)).toHaveLength(1)
})

it("une fiche courte est entière, sans « Voir plus » ; sans fiche, la leçon dit qu'elle arrive", async () => {
  const short = await show([simplify])
  expect(short.querySelector(`${REST}, button, .revision-fade`)).toBeNull()
  const empty = await render(<RevisionSheet revision={null} />)
  expect([empty.textContent, empty.querySelector(".sheet-screen, button")]).toEqual([t(".revision_empty"), null])
})

it("le statut d'une notion n'est donné qu'à l'équipe", () => {
  const draft = { ...simplify, status: "draft" }
  expect([lesson([draft]), lesson([draft], { isTeam: true })].map(({ notions }) => notions.map(({ status }) => status))).toEqual([
    [null],
    ["draft"],
  ])
})

it("« Voir plus » déplie sur place et donne le focus à la suite, « Voir moins » replie et rend le focus au bouton", async () => {
  const fetching = vi.fn()
  vi.stubGlobal("fetch", fetching)
  const root = await mount(<RevisionSheet revision={lesson([long, second])} />)
  const button = one(root, "button[aria-expanded]")
  const status = one(root, "p.sr-only[aria-live='polite']")
  const state = () => [
    root.querySelectorAll(`${REST}[hidden]`).length,
    one(root, ".revision-fade").hidden,
    button.getAttribute("aria-expanded"),
    button.textContent,
    status.textContent,
  ]
  const folded = [4, false, "false", t(".revision_more"), ""]
  expect([button.hidden, state()]).toEqual([false, folded])

  await press(button)
  expect(state()).toEqual([0, true, "true", t(".revision_less"), t(".revision_shown")])
  expect(document.activeElement).toBe(root.querySelector(REST))

  await press(button)
  expect([state(), document.activeElement === button]).toEqual([folded, true])
  expect(fetching).not.toHaveBeenCalled()
})

it.each([
  ["#notion-seconde", 0],
  ["#fiche-de-revision", 4],
  ["#%E0%A4%A", 4],
])("à l'arrivée sur %s, %i blocs restent repliés", async (hash, hidden) => {
  window.location.hash = hash
  const page = (
    <section id="fiche-de-revision">
      <RevisionSheet revision={lesson([long, second])} />
    </section>
  )
  expect((await mount(page)).querySelectorAll(`${REST}[hidden]`)).toHaveLength(hidden)
})

function Rereadable() {
  const [revision, setRevision] = useState(() => lesson([long, second]))
  return (
    <>
      <button id="reread" type="button" onClick={() => setRevision(lesson([long, second]))} />
      <RevisionSheet revision={revision} />
    </>
  )
}
it("une page relue revient repliée", async () => {
  const root = await mount(<Rereadable />)
  await press(one(root, "button[aria-expanded]"))
  expect(root.querySelector(`${REST}[hidden]`)).toBeNull()
  await press(one(root, "#reread"))
  expect(root.querySelectorAll(`${REST}[hidden]`)).toHaveLength(4)
})

it("CA-1 — « Je m'entraîne » est entre l'exemple et le piège, sans « Correction »", async () => {
  const root = await show([{ ...simplify, practice: [questions.twoBlanks, questions.choice] }])
  expect(texts(root, LABELS)).toEqual([ts(".remember"), ts(".method"), ts(".example"), tp(".title"), ts(".pitfall")])
  const form = one(root, "section.sheet-section .sheet-card[data-tone=practice] turbo-frame#practice_simplifier form")
  expect(form.getAttribute("action")).toBe("/courses/racines-carrees/notions/simplifier/practice_check")
  expect(form.querySelectorAll("ol.sheet-practice-questions > li")).toHaveLength(2)
  expect(texts(form, "button[type=submit]")).toEqual([tp(".check")])
  expect(root.querySelector(".sheet-practice-correction")).toBeNull()
  // CA-16 : l'indice se lit sans requête, dans un détail fermé.
  expect(texts(root, "details.sheet-practice-hint:not([open]) > *")).toEqual([tp(".hint"), "Écris l'égalité des trois rapports."])
})

it("CA-2 — sans entraînement, aucune trace de « Je m'entraîne » ; la fiche à imprimer n'en a jamais", async () => {
  const root = await show([simplify])
  expect([root.querySelector("[data-tone=practice]"), root.textContent?.includes(tp(".title"))]).toEqual([null, false])
  expect(lesson([{ ...simplify, practice: [questions.numeric] }], { printable: true }).notions[0]?.practice).toBeNull()
})

const everyKind: NotionInput = {
  ...simplify,
  practice: [
    questions.numeric,
    questions.fillBlank,
    questions.choice,
    questions.ordering,
    questions.matching,
    questions.written,
    { ...select(), content: "Le ___ est opposé à l'angle droit." },
    questions.notebook,
  ],
}
it("CA-3 — l'énoncé, les cases et les propositions, sans réponse, explication ni verdict, dans la page comme dans le modèle", async () => {
  const root = await show([everyKind])
  one(root, "form input[name=digest][type=hidden]")
  one(root, "input[name='answers[0][blanks][0]']")
  expect(root.querySelectorAll("select[name='answers[6][blanks][0]'] option")).toHaveLength(3)
  expect(root.querySelectorAll("input[type=radio][name='answers[2][ids][]']")).toHaveLength(3)
  one(root, "textarea[name='answers[5][text]']")
  const shown = [root.innerHTML, JSON.stringify(lesson([everyKind]))]
  for (const secret of [EXPLANATION, "4,8", "hypoténuse", "data-verdict", "aria-invalid", "checked", "correct", tp(".correction")])
    for (const page of shown) expect(page).not.toContain(secret)
})

it("CA-3 — un ordre et un relier ne sont pas dans l'ordre de leur solution, sans position ni identifiant", async () => {
  const model = lesson([{ ...simplify, practice: [questions.ordering, questions.matching] }])
  const root = await render(<Sheet sheet={model} />)
  const options = (question: number) =>
    texts(one(root, `#practice-simplifier-q${question + 1}-order-0[name='answers[${question}][order][]']`), "option").slice(1)
  const [steps, values] = [options(0), options(1)]
  expect(steps).not.toEqual(["Décomposer", "Séparer", "Calculer"])
  expect([...steps].sort()).toEqual(["Calculer", "Décomposer", "Séparer"])
  expect(values).not.toEqual(["3", "4", "5"])
  expect([...values].sort()).toEqual(["3", "4", "5"])
  expect(texts(root, "#practice-simplifier-q2 label")).toEqual(["racine de 9", "racine de 16", "racine de 25"])
  const sent = [...root.querySelectorAll("#practice-simplifier-q1-order-0 option")].map((option) => option.getAttribute("value"))
  expect(sent).toEqual(["", "0", "1", "2"])
  expect(JSON.stringify(model)).not.toMatch(/position|"id"/)
})

it("une liste de mots garde ses libellés ; dès qu'une proposition est une formule, le menu montre des lettres et la liste se lit à côté", async () => {
  const formula = {
    ...select(),
    answers: [
      { content: "$e^{7}$", correct: false, blank: 0 },
      { content: "$\\ln 7$", correct: true, blank: 0 },
    ],
  }
  const root = await show([{ ...simplify, practice: [select(), formula] }])
  const [plain, lettered] = [one(root, "#practice-simplifier-q1"), one(root, "#practice-simplifier-q2")]
  expect(texts(plain, "option").slice(1).sort()).toEqual(["faux 0", "juste 0"])
  expect(plain.querySelector("[data-option-value]")).toBeNull()
  expect(texts(lettered, "option").slice(1)).toEqual(["A", "B"])
  const list = one(lettered, "ol#practice-simplifier-q2-blank-0-propositions")
  expect(texts(list, ".sheet-practice-letter")).toEqual(["A", "B"])
  // La formule, brute ou déjà rendue : son écriture LaTeX reste dans la page.
  const formulas = texts(list, ".sheet-text").join()
  for (const latex of ["\\ln 7", "e^{7}"]) expect(formulas).toContain(latex)
  expect(texts(root, "option").join()).not.toMatch(/[$\\]/)
})

it("« À revoir » mène à l'exercice de la notion, sinon à la notion", async () => {
  const proposal = { essentialSlug: "simplifier", courseSlug: "racines-carrees" }
  const links = async (exercisePublicId: string | null) => {
    const proposals = new Map([["simplifier", { ...proposal, exercisePublicId }]]) as unknown as NonNullable<
      NonNullable<Parameters<typeof lesson>[1]>["proposals"]
    >
    const root = await show([simplify, second], { proposals })
    return [...root.querySelectorAll(".sheet-todo a")].map((link) => link.getAttribute("href"))
  }
  expect(await links("ex1")).toEqual(["/courses/racines-carrees/feuilles/notion-simplifier#sheet-exercise-ex1"])
  expect(await links(null)).toEqual(["/courses/racines-carrees#notion-simplifier"])
})

it("mes fiches : une carte par leçon, qui ramène à sa page de la liste ; sans fiche, l'état vide", async () => {
  const sheets = [
    { slug: "thales", name: "Thalès", levelName: "Tle", seriesName: "D", materialName: "Mathématiques" },
    { slug: "volcans", name: "Volcans", levelName: "3ème", seriesName: null, materialName: "SVT" },
  ]
  const index = async (page: number) => {
    const root = await render(<RevisionSheetsIndex sheets={sheets} page={page} pages={2} />, { path: "/student/fiches" })
    return [...root.querySelectorAll("#revision_sheets a")].map((link) => [
      link.getAttribute("href"),
      texts(link, "span.block").join(" | "),
    ])
  }
  expect(await index(1)).toEqual([
    ["/courses/thales/fiche?from=revision_sheets", "Thalès | Tle D · Mathématiques"],
    ["/courses/volcans/fiche?from=revision_sheets", "Volcans | 3ème · SVT"],
  ])
  expect((await index(2)).map(([href]) => href)).toEqual([
    "/courses/thales/fiche?from=revision_sheets&page=2",
    "/courses/volcans/fiche?from=revision_sheets&page=2",
  ])
  const empty = await render(<RevisionSheetsIndex sheets={[]} page={1} pages={0} />, { path: "/student/fiches" })
  expect(one(empty, "#revision_sheets_empty").textContent).toBe(ti(".empty"))
})

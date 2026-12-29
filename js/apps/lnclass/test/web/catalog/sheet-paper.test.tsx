// @vitest-environment happy-dom
import { describe, expect, it } from "vitest"
import type { PaperExercise, PaperQuestion, SheetResults, SheetTargets } from "#contracts/catalog/sheets.ts"
import courses from "#i18n/generated/catalog/courses.ts"
import { scope } from "#i18n/index.ts"
import type { Role } from "#web/lib/shell.ts"
import { Paper, type PaperProps } from "#web/screens/catalog/courses/sheets/paper.tsx"
import { one, render, texts } from "../communication/support.tsx"

const t = scope(courses, "catalog.courses.sheets.paper")
const question = (number: number, attributes: Partial<PaperQuestion> = {}): PaperQuestion => ({
  number,
  kind: "calculation",
  content: `Calcule ${number}.`,
  unit: null,
  points: 1,
  expected: null,
  choices: [],
  lists: [],
  image: null,
  ...attributes,
})
const exercise = (number: number, questions: PaperQuestion[], attributes: Partial<PaperExercise> = {}): PaperExercise => ({
  publicId: `exo${number}`,
  number,
  statement: `Énoncé ${number}.`,
  statementBlocks: null,
  figure: null,
  title: `Titre ${number}`,
  questions,
  ...attributes,
})
const mcq = (number: number, attributes: Partial<PaperQuestion> = {}) =>
  question(number, { kind: "mcq", content: `Affirmation ${number}`, choices: ["Un", "Deux", "Trois", "Quatre"], ...attributes })
const first = exercise(1, [
  question(1, { kind: "true_false", content: "(MN) est parallèle à (BC)." }),
  mcq(2),
  mcq(3),
  mcq(4),
  mcq(5, { expected: 2 }),
  question(6, { content: "Calcule AM.", unit: "cm" }),
])
const second = exercise(2, [question(1, { points: 2 }), question(2, { points: 2 })])
const results: SheetResults = { today: "2026-12-09", done: {}, due: {} }
const base: PaperProps = {
  kind: "devoirs",
  number: 1,
  material: "Mathématiques",
  headerLeft: "3ème",
  headerRight: "Thalès",
  title: "Thalès, réciproque",
  exercises: [first, second],
  sheetId: "sujet-1",
  mode: "reading",
  student: { results, fillPath: "/courses/thales/feuilles/sujet-1/remplir" },
}
const show = (props: Partial<PaperProps> = {}, role: Role = "student") => render(<Paper {...base} {...props} />, { role })
const only = async (questions: PaperQuestion[]) => one(await show({ exercises: [exercise(1, questions)] }), "section.ps-paper-exercise")

describe("l'épreuve", () => {
  it("cartouche, titre, consigne, exercices et leurs points, pied ; ni champ ni aide", async () => {
    const paper = one(await show(), "#sujet-1.ps-sheet.ps-paper.ps-paper--cards")
    expect(one(paper, ".ps-header").textContent).toContain("MATHÉMATIQUES")
    expect(one(paper, "h1.ps-paper-heading").textContent).toBe("ÉPREUVE DE MATHÉMATIQUES")
    expect(one(paper, ".ps-paper-name").textContent).toBe("Prépare devoirs n°1 · Thalès, réciproque")
    expect(one(paper, ".ps-paper-rubric").textContent).toBe("Cette épreuve comporte 2 exercices.")
    expect(texts(paper, "h2")).toEqual(["Exercice 1 (6 points)", "Exercice 2 (4 points)"])
    expect(one(paper, ".ps-paper-footer").textContent).toBe("Sujet d'entraînement rédigé par Lnclass. Ce n'est pas un sujet officiel.")
    expect(paper.querySelector("input, select, textarea, fieldset, form, button:not(.ps-xcard-toggle), .ps-hint, .ps-remember")).toBeNull()
  })

  it("les points s'additionnent, « 2,5 points », « 1 point », rien sans question", async () => {
    const half = exercise(1, [question(1), question(2), question(3, { points: 0.5 })])
    const root = await show({ exercises: [half, exercise(2, [question(1)]), exercise(3, [])] })
    expect(texts(root, "h2").map((title) => title.trim())).toEqual(["Exercice 1 (2,5 points)", "Exercice 2 (1 point)", "Exercice 3"])
    expect(one(root, "#sheet-exercise-exo3").querySelector("table, ol")).toBeNull()
    expect(one(root, "#sheet-exercise-exo3 .ps-paper-statement").textContent).toBe("Énoncé 3.")
  })
})

describe("les suites de questions", () => {
  it("des QCM qui se suivent : un tableau N°, Affirmation, A à D ; deux réponses attendues se disent", async () => {
    const section = one(await show(), "#sheet-exercise-exo1")
    const table = one(section, "table.ps-paper-table--mcq")
    expect(texts(section, ".ps-paper-instruction")[1]).toBe(t(".instruction.mcq_multiple"))
    expect(one(table, "caption").textContent).toBe("Exercice 1, affirmations b à e")
    expect(texts(table, "thead th")).toEqual(["N°", "Affirmation", "A", "B", "C", "D"])
    expect(texts(table, "tbody th")).toEqual(["b", "c", "d", "e"])
    expect(texts(table, "tbody tr:first-child td[data-letter]")).toEqual(["Un", "Deux", "Trois", "Quatre"])
    expect(texts(table, ".ps-instruction")).toEqual(["Coche 2 réponses."])
    one(table, "tr:last-child .ps-instruction")
  })

  it("vrai ou faux : N° et Affirmation, « indique V ou F »", async () => {
    const section = one(await show(), "#sheet-exercise-exo1")
    const table = one(section, "table.ps-paper-table--tf")
    expect(texts(section, ".ps-paper-instruction")[0]).toBe(t(".instruction.true_false"))
    expect(one(table, "caption").textContent).toBe("Exercice 1, affirmations a à a")
    expect([texts(table, "thead th"), texts(table, "tbody th, tbody td")]).toEqual([
      ["N°", "Affirmation"],
      ["a", "(MN) est parallèle à (BC)."],
    ])
  })

  it("les autres en liste, avec leur lettre et leur unité", async () => {
    const root = await show()
    expect(texts(root, "#sheet-exercise-exo1 ol.ps-paper-list > li")).toEqual(["f. Calcule AM. …… cm"])
    expect(texts(root, "#sheet-exercise-exo2 ol.ps-paper-list > li")).toHaveLength(2)
    expect(root.querySelector("#sheet-exercise-exo2 table")).toBeNull()
  })

  it("une seule réponse exacte par QCM : la consigne le dit", async () => {
    expect(one(await only([mcq(1)]), ".ps-paper-instruction").textContent).toBe(t(".instruction.mcq"))
  })

  it("deux trous : deux points de suspension, jamais le repère ; un ordre à remettre : ses éléments", async () => {
    const blanks = question(1, { kind: "fill_in", content: "Le côté ___ est l'___ du triangle." })
    const ordering = question(2, { kind: "other", content: "Remets dans l'ordre.", lists: [["Décomposer", "Séparer", "Calculer"]] })
    const section = await only([blanks, ordering])
    expect(one(section, ".ps-paper-list > li:first-child").textContent).toBe("a. Le côté … est l'… du triangle.")
    expect(texts(section, "ul.ps-paper-items li")).toEqual(["Décomposer", "Séparer", "Calculer"])
  })

  it("une suite qui reprend garde ses lettres", async () => {
    const section = await only([question(1, { kind: "true_false" }), question(2), question(3, { kind: "true_false" })])
    expect([texts(section, "table tbody th"), texts(section, "ol b")]).toEqual([["a", "c"], ["b."]])
  })
})

describe("la barre de chaque exercice", () => {
  const targets: SheetTargets = {
    classrooms: [{ publicId: "cls1", name: "3e 1", needsSessionDays: false, nextSessionOn: "2026-10-12" }],
    states: { exo2: { cls1: { assignmentPublicId: "asg2", dueOn: "2026-10-15" } } },
  }

  it("l'élève : « Commencer » à l'ancre de l'exercice, ou « Voir ma correction » et sa médaille", async () => {
    const done = { exo2: { sessionPublicId: "ses2", tier: "gold" as const, gradeOn20: 16 } }
    const root = await show({
      student: { results: { today: "2026-12-09", done, due: { exo1: null } }, fillPath: "/courses/thales/feuilles/sujet-1/remplir" },
    })
    const start = one(root, "#sheet-exercise-exo1 a.ps-xcard-go")
    expect([start.textContent, start.getAttribute("href")]).toEqual([
      "Commencer",
      "/courses/thales/feuilles/sujet-1/remplir#sheet-exercise-exo1",
    ])
    expect(one(root, "#sheet-exercise-exo1 .ps-xcard-tag--due").textContent).toBe(t(".card.due"))
    expect(one(root, "#sheet-exercise-exo2 a.ps-xcard-correction").getAttribute("href")).toBe(
      "/sessions/ses2/result?return_to=sheet&sheet=sujet-1",
    )
    expect(one(root, "#sheet-exercise-exo2 .ps-xcard-mine").textContent).toContain("Or")
  })

  it("l'enseignante dans sa classe : « Assigner » ou l'assignation sous chaque exercice, jamais « Commencer »", async () => {
    const success = { exo2: { presentCount: 30, doneCount: 12, passedCount: 8 } }
    const root = await show({ mode: "teacher", student: null, targets, success, medals: { exo2: { gold: 3 } } }, "teacher")
    expect(one(root, "#sheet-exercise-exo1 #assignment_cls1_Exercise_exo1").textContent).toContain("Assigner")
    expect(one(root, "#sheet-exercise-exo2 #assignment_cls1_Exercise_exo2").textContent).toContain("Assigné pour jeu. 15 oct.")
    expect(one(root, "#sheet-stat-exo2 a").getAttribute("href")).toBe("/classrooms/cls1/assignments/asg2")
    expect(one(root, "#sheet-exercise-exo2 .ps-xcard-tag--done").textContent).toBe(t(".card.done", { done: 12, total: 30 }))
    expect(root.querySelector("a.ps-xcard-go, #sheet-batch-bar, .ps-paper-exercise input:not([type=hidden])")).toBeNull()
  })

  it("l'équipe : « Brouillon » ou « Publié », et un brouillon ne s'assigne pas", async () => {
    const exercises = [exercise(1, first.questions, { status: "published" }), exercise(2, second.questions, { status: "draft" })]
    const root = await show({ exercises, mode: "team", student: null, targets, studentsDone: { exo1: 4 } }, "team")
    expect(texts(root, ".ps-xcard-head [id^=content_status]")).toEqual(["Publié", "Brouillon — visible uniquement par l'équipe"])
    expect(one(root, "#sheet-exercise-exo1 .ps-btn--primary").textContent).toBe("Assigner à 3e 1")
    expect(one(root, "#sheet-exercise-exo2").querySelector("[id^=assignment_]")).toBeNull()
    expect(texts(root, ".ps-xcard-done")).toEqual([4, 0].map((count) => t(".card.students_done", { count })))
  })

  it("la direction lit l'épreuve nue, sans rien assigner", async () => {
    const root = await show({ mode: "teacher", student: null }, "school_admin")
    expect(root.querySelector(".ps-xcard, .ps-paper--cards, [id^=assignment_], a.ps-xcard-go")).toBeNull()
    expect(texts(root, "h2").map((title) => title.trim())).toEqual(["Exercice 1 (6 points)", "Exercice 2 (4 points)"])
  })
})

it("le HTML de l'éditeur dans les tableaux : rendu, jamais de balise affichée ; « a < b » et <script> restent du texte", async () => {
  const section = await only([
    question(1, { kind: "true_false", content: "<p>Le <strong>narrateur</strong> parle.</p>" }),
    mcq(2, { content: "<p>Si a < b <script>x()</script></p>", choices: ["<p>Le <em>héros</em></p>", "<ul><li>un</li></ul>"] }),
    question(3, { content: "<p>Cite deux temps.</p>", lists: [["<p>passé</p>"]] }),
  ])
  const statement = one(section, ".ps-paper-table--tf td")
  expect(statement.querySelector("strong")?.textContent).toBe("narrateur")
  expect(statement.querySelector("p, .block")).toBeNull()
  expect(section.textContent).not.toMatch(/<\/?(p|strong|em|ul|li)>/)
  expect(section.querySelector("script")).toBeNull()
  expect(texts(section, ".ps-paper-table--mcq tbody td")[0]).toBe("Si a < b <script>x()</script>")
  expect(one(section, "td[data-letter=A] em").textContent).toBe("héros")
  expect(one(section, "td[data-letter=B] ul li").textContent).toBe("un")
  expect(texts(section, ".ps-paper-items li")).toEqual(["passé"])
})

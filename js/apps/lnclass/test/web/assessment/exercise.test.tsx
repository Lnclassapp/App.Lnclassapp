// @vitest-environment happy-dom
import { expect, it, vi } from "vitest"
import type { ExerciseModel, SheetCorrection, SheetQuestion } from "#contracts/assessment/exercises.ts"
import type { Role } from "#web/lib/shell.ts"
import { ExerciseShow } from "#web/screens/assessment/exercises/show.tsx"
import { withAdultParts } from "#web/screens/assessment/exercises/views.ts"
import { one, render, texts } from "../communication/support.tsx"

// La figure et le menu d'état ont leurs propres tests ; ici, leur place dans la page.
vi.mock("#web/components/figure.tsx", () => ({ Figure: ({ description }: { description: string }) => <figure>{description}</figure> }))
vi.mock("#web/screens/catalog/content-status-helper.ts", () => ({
  ContentStatusPanel: ({ type, contentKey, status }: Record<string, string>) => <b id={`content_status_${type}_${contentKey}`}>{status}</b>,
  ContentTransitionItems: ({ type, contentKey }: Record<string, string>) => <i id={`content_transitions_${type}_${contentKey}`} />,
}))

const CORRECTION: SheetCorrection = { explanation: null, criteria: [], answers: [], numericTolerance: null }
const question = (number: number, kind: SheetQuestion["kind"], more: Partial<SheetQuestion> = {}): SheetQuestion => ({
  number,
  kind,
  type: kind === "choice" ? "single_choice" : kind,
  content: `Énoncé ${number}`,
  answers: [],
  items: [],
  prompts: [],
  image: null,
  unit: null,
  starter: null,
  correction: null,
  ...more,
})
const proposals = (correct: boolean | null) => [
  { content: "Deux", correct },
  { content: "Quatre", correct: correct === null ? null : false },
]
const solved = (more: Partial<SheetCorrection>) => ({ correction: { ...CORRECTION, ...more } })
const items = (...contents: string[]) => contents.map((content, index) => ({ index, content }))
const PROGRESS = { startedSessionPublicId: null, isDone: false, best: null, resumeAt: null }

const show = async (more: Partial<ExerciseModel> = {}, role: Role = "student") => {
  const exercise: ExerciseModel = {
    publicId: "exo1",
    title: "Méiose",
    type: "evaluation",
    course: { slug: "genetique", name: "Génétique" },
    essential: { slug: "la-meiose", name: "La méiose" },
    statement: "Deux divisions.",
    statementBlocks: [],
    figure: null,
    questions: [question(1, "choice", { answers: proposals(null) }), question(2, "choice", { answers: proposals(null) })],
    scale: null,
    status: null,
    progress: role === "student" ? PROGRESS : null,
    targets: null,
    ...more,
  }
  return render(<ExerciseShow {...(await withAdultParts(exercise))} />, { role, path: "/exercises/exo1" })
}

it("l'élève lit la feuille, sans rien à remplir ni marque de correction, et « Faire l'exercice »", async () => {
  const page = await show()
  expect(one(page, "#exercise_header h1").textContent).toBe("Méiose")
  expect(one(page, "#exam-instructions").textContent).toBe("2 questions")
  expect(one(page, "#exercise_context").textContent).toBe("La méiose")
  expect(one(page, "#exercise_header .ui-badge").textContent).toBe("Évaluation")
  expect(one(page, "#exercise_statement").textContent).toBe("Deux divisions.")
  expect(page.querySelectorAll("a[href='/courses/genetique#notion-la-meiose']")).toHaveLength(1)
  expect(page.querySelectorAll("#exercise_questions li.question")).toHaveLength(2)
  expect(texts(page, "#sheet-question-1 .sr-only")).toEqual(["Question 1, "])
  expect(texts(page, "#sheet-question-1 li.answer")).toEqual(["A.Deux", "B.Quatre"])
  expect(page.querySelectorAll("#exercise_questions :is(input, textarea, select, form), [data-correct]")).toHaveLength(0)
  const form = one<HTMLFormElement>(page, "#exercise_actions form#start-exercise-form")
  expect(form.getAttribute("action")).toBe("/exercises/exo1/sessions")
  expect(form.querySelector("input[name=restart]")).toBeNull()
  const button = one<HTMLButtonElement>(form, "button[type=submit]")
  expect([button.textContent, button.disabled]).toEqual(["Faire l'exercice", false])
  expect(one(form, "#offline-start-unavailable").hidden).toBe(true)
})

it("la solution de chaque type sous sa question, pour qui la reçoit ; aucune sinon", async () => {
  const kinds: [SheetQuestion["kind"], Partial<SheetQuestion>, Partial<SheetCorrection>, RegExp, RegExp | null][] = [
    ["choice", { answers: proposals(true) }, { explanation: "Deux divisions en tout." }, /Deux\s*Proposition correcte/, null],
    [
      "fill_blank",
      { content: "Le ___ et ___ ." },
      { answers: [{ content: "nucléole", matchContent: null }] },
      /Le …………… et ___ \./,
      /nucléole/,
    ],
    ["select", { content: "Un ___ .", answers: proposals(true) }, {}, /Un …………… \./, null],
    [
      "numeric",
      { unit: "cm" },
      { answers: [{ content: "42,75", matchContent: null }], numericTolerance: 0.25 },
      /: …………… cm/,
      /42,75.*à 0,25 près/,
    ],
    ["ordering", { items: items("Fin", "Début") }, { answers: [{ content: "Début", matchContent: null }] }, /A\.Fin\s*B\.Début/, /Début/],
    [
      "matching",
      { prompts: ["chat"], items: items("aboie", "miaou") },
      { answers: [{ content: "chat", matchContent: "miaou" }] },
      /1\.chat.*A\.aboie.*B\.miaou/,
      /chat → miaou/,
    ],
    ["written", { starter: "Je pense" }, { criteria: ["Je conclus"] }, /Je pense/, null],
    ["notebook", {}, { explanation: "Corrigé du cahier." }, /cahier/, null],
  ]
  const questions = kinds.map(([kind, more], index) => question(index + 1, kind, more))
  const page = await show({ questions: questions.map((one, index) => ({ ...one, ...solved(kinds[index]?.[2] ?? {}) })) }, "teacher")
  const hidden = questions.map((one) => ({ ...one, answers: one.answers.map(({ content }) => ({ content, correct: null })) }))
  const student = await show({ questions: hidden })
  for (const [index, [kind, , , sheet, solution]] of kinds.entries()) {
    const shown = one(page, `#sheet-question-${index + 1}`)
    expect(shown.textContent, kind).toMatch(sheet)
    const [found] = texts(shown, "div[data-correct]")
    if (solution) expect(found, kind).toMatch(solution)
    else expect(found, kind).toBeUndefined()
  }
  expect(one(page, "#sheet-question-1 .bg-info-soft").textContent).toBe("Deux divisions en tout.")
  expect(texts(page, "#sheet-question-7 li")).toEqual(["Je conclus"])
  expect(texts(page, "#sheet-question-8 .bg-info-soft")).toEqual(["Corrigé du cahier."])
  expect(page.querySelector("#exercise_actions")).toBeNull()
  expect(student.querySelectorAll("[data-correct], .bg-info-soft, .bg-success-soft")).toHaveLength(0)
})

it("chaque question dit son format", async () => {
  const formats = {
    true_false: "Vrai ou faux",
    single_choice: "Une seule réponse",
    multiple_correct_2: "Plusieurs réponses",
    multiple_correct_3: "Plusieurs réponses",
    fill_blank: "Texte à trous",
    numeric: "Réponse en nombre",
    ordering: "Remettre dans l'ordre",
    matching: "Relier",
    select: "Choix dans une liste",
    written: "Réponse rédigée",
    notebook: "Sur le cahier",
  }
  const page = await show({ questions: Object.keys(formats).map((type, index) => question(index + 1, "choice", { type })) })
  expect(texts(page, "[id$='-format']")).toEqual(Object.values(formats))
})

it("le barème, l'image et le sujet en blocs à leur place", async () => {
  const image = { publicId: "img1", alt: "Une pile", width: 64, height: 48 }
  const page = await show({
    scale: 2.5,
    questions: [question(1, "notebook", { image })],
    statement: "",
    statementBlocks: [{ type: "document", title: "Document 1", text: "Un extrait." }],
    figure: { kind: "triangle", params: {}, controls: [], description: "Un triangle" } as never,
  })
  expect(one(page, "#exam-instructions").textContent).toBe("1 question · barème : 2,5 points")
  expect(one(page, "#sheet-question-1 img").getAttribute("src")).toBe("/images/questions/img1")
  expect(page.querySelector("#exercise_statement")).toBeNull()
  expect(one(page, "#exercise_figure figure").textContent).toBe("Un triangle")
  expect(one(page, "#exercise_statement_card").querySelector("#exercise_statement_blocks")).not.toBeNull()
})

it("une copie en cours se reprend ou se recommence ; une copie rendue se refait, avec sa meilleure note et sa médaille ; en pause, l'heure seule", async () => {
  const started = await show({ progress: { ...PROGRESS, startedSessionPublicId: "copie1" } })
  expect(one(started, "#exercise_actions a[href='/sessions/copie1']").textContent).toBe("Reprendre ma copie")
  const restart = one(started, "#restart-exercise-form")
  expect(one<HTMLInputElement>(restart, "input[type=hidden]").value).toBe("true")
  expect(one(restart, "button").textContent).toBe("Recommencer")
  expect(started.querySelector("#start-exercise-form")).toBeNull()

  const again = await show({ progress: { ...PROGRESS, isDone: true, best: { gradeOn20: 17, level: "gold" } } })
  expect(one(again, "#start-exercise-form button").textContent).toBe("Refaire l'exercice")
  expect(one(again, "#exercise_best").textContent).toMatch(/^Ta meilleure note : 17\/20 Or/)
  expect(one(again, "#exercise_actions").textContent).not.toMatch(/%|barème/)
  const none = await show({ progress: { ...PROGRESS, isDone: true, best: { gradeOn20: null, level: null } } })
  expect(one(none, "#exercise_best").textContent).toBe("Ta dernière copie : À refaire")

  const resumeAt = "2026-10-28T10:50:00.000Z"
  for (const startedSessionPublicId of [null, "copie1"]) {
    const paused = await show({ progress: { ...PROGRESS, startedSessionPublicId, resumeAt } })
    expect(one(paused, "#exercise_paused").textContent).toBe("Tu pourras recommencer à 10 h 50.")
    expect(paused.querySelectorAll("#exercise_actions form")).toHaveLength(0)
  }
})

it("l'enseignant : une bascule par classe, ou aucune classe de ce niveau", async () => {
  const target = (publicId: string, name: string, assignmentPublicId: string | null) => ({
    publicId,
    name,
    assignmentPublicId,
    needsSessionDays: false,
    dueOn: null,
  })
  const targets = { level: "Tle D", classrooms: [target("c1", "Tle D 1", null), target("c2", "Tle D 2", "devoir1")] }
  const page = await show({ targets }, "teacher")
  expect(page.querySelector("#start-exercise-form, #restart-exercise-form")).toBeNull()
  expect(one(page, "#exercise_assign ul").getAttribute("aria-label")).toBe("Assigner « Méiose » à vos classes")
  expect(one(page, "#exercise_assign h2").textContent).toBe("Assigner à mes classes")
  expect(texts(page, "#exercise_assign li")).toEqual([
    expect.stringMatching(/Tle D 1.*Assigner/),
    expect.stringMatching(/Tle D 2.*Assigné/),
  ])
  const none = await show({ targets: { level: "Tle D", classrooms: [] } }, "teacher")
  expect(one(none, "#exercise_assign_none").textContent).toBe("Aucune de vos classes n'est en Tle D.")
})

it("l'équipe : le statut et le menu ; un exercice vide ou de toute la leçon le dit", async () => {
  const page = await show({ status: "draft", questions: [], essential: null }, "team")
  expect(one(page, "#content_status_exercise_exo1").textContent).toBe("draft")
  expect(one(page, "button[aria-haspopup=menu][aria-label='Actions pour Méiose']")).toBeTruthy()
  expect(page.querySelector("a[href*='/edit']")).toBeNull()
  expect(one(page, "#exercise_questions_empty").textContent).toContain("Cet exercice n'a pas encore de questions.")
  expect(one(page, "#exam-instructions").textContent).toBe("Aucune question")
  expect(one(page, "#exercise_context").textContent).toBe("Toute la leçon")
  expect(page.querySelectorAll("a[href='/courses/genetique#toute-la-lecon']")).toHaveLength(1)
  expect(page.querySelector("#exercise_assign")).toBeNull()
})

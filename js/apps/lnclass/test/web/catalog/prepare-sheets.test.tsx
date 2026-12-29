// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest"
import type { FillSheetModel, PrepareSheetHeading, PrepareSheetModel } from "#contracts/catalog/prepare-sheets.ts"
import type { FillExercise, PaperExercise } from "#contracts/catalog/sheets.ts"
import type { ClassroomPrepareSheetModel } from "#contracts/classroom/classroom-prepare-sheets.ts"
import type { AssignedSheetHeading } from "#contracts/classroom/student-assigned-sheets.ts"
import type { Role } from "#web/lib/shell.ts"
import { PrepareSheetFill } from "#web/screens/catalog/prepare-sheets/fill.tsx"
import { PrepareSheetShow } from "#web/screens/catalog/prepare-sheets/show.tsx"
import { ClassroomPrepareSheet } from "#web/screens/classroom/classroom-prepare-sheets/show.tsx"
import { AssignedSheetFill } from "#web/screens/classroom/student-assigned-sheets/fill.tsx"
import { AssignedSheetShow } from "#web/screens/classroom/student-assigned-sheets/show.tsx"
import { one, render, texts } from "../communication/support.tsx"

vi.mock("#web/components/figure.tsx", () => ({ Figure: () => null }))
vi.mock("#web/screens/catalog/content-status-helper.ts", () => ({
  ContentStatusMenu: ({ contentKey, status }: { contentKey: string; status: string }) => <b id={`status_${contentKey}`}>{status}</b>,
}))

const paper = (number: number, attributes: Partial<PaperExercise> = {}): PaperExercise => ({
  publicId: `exo${number}`,
  number,
  statement: `Énoncé ${number}.`,
  statementBlocks: null,
  figure: null,
  questions: [
    { number: 1, kind: "mcq", content: "Lequel ?", unit: null, points: 1, expected: null, choices: ["Un", "Deux"], lists: [], image: null },
  ],
  ...attributes,
})
const fillable = (number: number, attributes: Partial<FillExercise> = {}): FillExercise => ({
  publicId: `exo${number}`,
  number,
  statement: `Énoncé ${number}.`,
  statementBlocks: null,
  figure: null,
  hint: null,
  questions: [
    {
      number: 1,
      kind: "calculation",
      content: "Calcule AM.",
      unit: "cm",
      expected: null,
      choices: [],
      play: null,
      image: null,
      hint: null,
      response: null,
      verdict: null,
    },
  ],
  copy: null,
  due: false,
  ...attributes,
})
const heading: PrepareSheetHeading = {
  courseSlug: "thales",
  courseName: "Thalès",
  materialName: "Mathématiques",
  levelName: "3ème",
  sheet: { domId: "sujet-1", kind: "subject", number: 1, title: "Démontrer", total: 2, note: "Thalès" },
}
const model: PrepareSheetModel = {
  ...heading,
  exercises: [paper(1), paper(2)],
  mode: "reading",
  targets: null,
  results: { done: {}, due: {} },
  studentsDone: null,
  studyRoomAvailable: false,
}
const teacher: Partial<PrepareSheetModel> = { mode: "teacher", results: null }
const targets = {
  classrooms: [{ publicId: "cls1", name: "3e 1", needsSessionDays: false, nextSessionOn: null }],
  states: {},
  scopeLabel: "3ème",
}
const show = (given: Partial<PrepareSheetModel> = {}, role: Role = "student") =>
  render(<PrepareSheetShow model={{ ...model, ...given }} />, { role, path: "/courses/thales/feuilles/sujet-1" })
const hrefs = (root: ParentNode, selector: string) => [...root.querySelectorAll(selector)].map((link) => link.getAttribute("href"))

describe("le sujet d'une feuille", () => {
  it("l'élève : l'épreuve, le retour à la leçon et « Commencer » sur chaque carte", async () => {
    const root = await show()
    expect(one(root, "h1.ps-paper-heading").textContent).toBe("ÉPREUVE DE MATHÉMATIQUES")
    expect(one(root, ".ps-paper-name").textContent).toBe("Prépare devoirs n°1 · Démontrer")
    expect(one(root, "a[href='/courses/thales#sujet-1']").textContent).toContain("Thalès")
    expect(hrefs(root, "a.ps-xcard-go")).toEqual([1, 2].map((n) => `/courses/thales/feuilles/sujet-1/remplir#sheet-exercise-exo${n}`))
    expect(root.querySelector("a.ps-start, #assign_targets_none, a[href^='/salle-de-revision/depuis-lecon']")).toBeNull()
  })

  it("l'enseignante : « Assigner », et « Ajouter aux Révisions » avec une classe du pilote", async () => {
    const root = await show({ ...teacher, targets, studyRoomAvailable: true }, "teacher")
    expect(one(root, "#sheet-exercise-exo1 #assignment_cls1_Exercise_exo1").textContent).toContain("Assigner")
    expect(hrefs(root, "a[href^='/salle-de-revision/depuis-lecon']")).toEqual(["/salle-de-revision/depuis-lecon/thales/sujet-1"])
    expect(root.querySelector("#assign_targets_none, a.ps-xcard-go")).toBeNull()
  })

  it("sans classe du niveau, la page le dit", async () => {
    const root = await show({ ...teacher, targets: { ...targets, classrooms: [] } }, "teacher")
    expect(one(root, "#assign_targets_none").textContent).toMatch(/Aucune de vos classes n'est en 3ème/)
  })

  it("depuis une classe : ses bascules, le nombre de faits et le retour à la leçon dans la classe", async () => {
    const inClass: ClassroomPrepareSheetModel = {
      ...heading,
      sheet: { domId: "notion-reciproque", kind: "notion", number: 1, title: "Réciproque", total: 1, note: null },
      classroomPublicId: "cls1",
      exercises: [paper(1, { title: "Exercice notion" })],
      mode: "teacher",
      canAssign: true,
      targets,
      success: { exo1: { presentCount: 2, doneCount: 1, passedCount: 1 } },
      medals: {},
      studentsDone: null,
    }
    const root = await render(<ClassroomPrepareSheet model={inClass} />, { role: "teacher" })
    expect(one(root, ".ps-paper-name").textContent).toBe("Prépare interros n°1 · Réciproque")
    expect(one(root, "a[href='/classrooms/cls1/courses/thales#notion-reciproque']").textContent).toContain("Thalès")
    expect(one(root, "#sheet-stat-exo1").textContent).toBe("1/2 faits")
    one(root, "#assignment_cls1_Exercise_exo1")

    const direction = { ...inClass, canAssign: false, targets: null }
    const read = await render(<ClassroomPrepareSheet model={direction} />, { role: "school_admin" })
    one(read, "#sheet-success-exo1")
    expect(read.querySelector(".ps-xcard, [id^=assignment_]")).toBeNull()

    const team: ClassroomPrepareSheetModel = { ...inClass, mode: "team", exercises: [paper(1, { status: "published" })], studentsDone: {} }
    const staff = await render(<ClassroomPrepareSheet model={team} />, { role: "team" })
    expect([one(staff, "#status_exo1").textContent, one(staff, ".ps-xcard-done").textContent]).toEqual([
      "published",
      "Personne ne l'a encore fait",
    ])
  })
})

describe("la feuille à remplir", () => {
  const fill: FillSheetModel = {
    ...heading,
    exercises: [fillable(1, { copy: { sessionPublicId: "ses1", passed: true } }), fillable(2)],
    redo: null,
  }

  it("progression, notions mobilisées, « Lire le sujet », et la feuille postée avec la vérification", async () => {
    const root = await render(<PrepareSheetFill model={fill} />, { path: "/courses/thales/feuilles/sujet-1/remplir" })
    expect(one(root, "#sheet-progress-sujet-1").textContent).toBe("1 / 2 exercice réussi")
    expect(one(root, ".ps-remember").textContent).toBe("Notions mobilisées : Thalès")
    expect(one(root, "a[href='/courses/thales/feuilles/sujet-1']").textContent).toContain("Lire le sujet")
    expect(one(root, "#sheet-exercise-exo2 button.ps-btn--primary").textContent).toBe("Vérifier ma réponse")
    const sent = [...root.querySelectorAll<HTMLInputElement>("#sheet-exercise-exo2 input[type=hidden]")]
    expect(sent.map(({ name, value }) => [name, value])).toEqual([
      ["return_to", "sheet"],
      ["sheet", "sujet-1"],
    ])
    expect(root.querySelector("fieldset[disabled], a.ps-start, .ps-xcard")).toBeNull()
    one(root, ".ps-footer button")
  })

  it("une notion : « À retenir » ; sans texte, pas d'encadré", async () => {
    const sheet = { domId: "toute-la-lecon", kind: "lesson_wide" as const, number: 2, title: null, total: 2, note: "Retiens." }
    const root = await render(<PrepareSheetFill model={{ ...fill, sheet }} />)
    expect(one(root, ".ps-title").textContent).toBe("Prépare interros n°2")
    expect(one(root, ".ps-remember").textContent).toMatch(/À retenir.*Retiens\./)
    const bare = await render(<PrepareSheetFill model={{ ...fill, sheet: { ...sheet, note: null } }} />)
    expect(bare.querySelector(".ps-remember")).toBeNull()
  })
})

describe("un devoir reçu", () => {
  const received: AssignedSheetHeading = {
    domId: "devoir-abc",
    kind: "devoirs",
    number: 1,
    position: 1,
    total: 1,
    assignedOn: "2026-10-05",
    dueOn: "2026-10-08",
    notion: "La propriété de Thalès",
    remember: "Retiens.",
    notions: ["La propriété de Thalès", "La réciproque"],
    courses: ["Thalès"],
    materials: ["Mathématiques"],
  }

  it("à lire : une seule commande, « Commencer l'exercice », et le retour à « Ma classe »", async () => {
    const root = await render(<AssignedSheetShow model={{ ...received, exercises: [paper(1), paper(2), paper(3)] }} />)
    expect(one(root, ".ps-paper-name").textContent).toMatch(/^Prépare devoirs n°1/)
    expect(texts(root, ".ps-paper-exercise h2")).toHaveLength(3)
    const start = one(root, "a.ps-start")
    expect([start.textContent, start.getAttribute("href")]).toEqual([
      "Commencer l'exercice",
      "/students/classroom/devoirs/devoir-abc/remplir",
    ])
    expect(one(root, "a[href='/students/classroom#devoir-abc']").textContent).toContain("Ma classe")
    expect(root.querySelector(".ps-paper :is(input, select, textarea, fieldset, button, form)")).toBeNull()
  })

  it("à remplir : « Rendre à l'enseignant » avec son assignation ; rendu, « Vérifier ma réponse » sans elle", async () => {
    const exercises = [fillable(1), fillable(2, { copy: { sessionPublicId: "ses2", passed: false } })]
    const handIns = { exo1: "asg1", exo2: "asg2" }
    const root = await render(<AssignedSheetFill model={{ ...received, exercises, handIns, redo: null }} />)
    const hidden = (id: string) =>
      Object.fromEntries(
        [...root.querySelectorAll<HTMLInputElement>(`#sheet-exercise-${id} input[type=hidden]`)].map((i) => [i.name, i.value]),
      )
    expect(one(root, "#sheet-exercise-exo1 button.ps-btn--primary").textContent).toBe("Rendre à l'enseignant")
    expect(hidden("exo1")).toEqual({ return_to: "class", sheet: "devoir-abc", assignment_public_id: "asg1" })
    expect(one(root, "#sheet-exercise-exo2 button.ps-btn--primary").textContent).toBe("Vérifier ma réponse")
    expect(hidden("exo2")).toEqual({ return_to: "class", sheet: "devoir-abc" })
    expect(one(root, ".ps-remember").textContent).toBe("Notions mobilisées : La propriété de Thalès et La réciproque")
    expect(one(root, ".ps-title-block").textContent).toMatch(/À rendre le jeudi 8 oct\.$/)
    expect(one(root, "a[href='/students/classroom/devoirs/devoir-abc']").textContent).toContain("Lire le sujet")
    expect(root.querySelector(".ps-footer button")).toBeNull()
  })
})

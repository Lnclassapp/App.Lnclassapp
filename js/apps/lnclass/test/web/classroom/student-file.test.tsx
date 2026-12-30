import { describe, expect, it } from "vitest"
import type { SelfPractice, StudentFileAssignment, StudentFileModel } from "#contracts/classroom/classroom-students.ts"
import type { Role } from "#web/lib/shell.ts"
import { Show } from "#web/screens/classroom/classroom-students/show.tsx"
import { page, user } from "../public-support.tsx"

const work = (index: number, given: Partial<StudentFileAssignment> = {}): StudentFileAssignment => ({
  publicId: `a${index}`,
  exerciseTitle: `Devoir ${index}`,
  materialName: "Mathématiques",
  materialCategory: "science",
  dueOn: "2026-12-10",
  status: "done",
  doneOn: "2026-12-09",
  trend: "progress",
  sessionsCount: 2,
  bestSessionPublicId: `b${index}`,
  gradeOn20: 17,
  medal: "gold",
  ...given,
})
const undone = { doneOn: null, trend: null, sessionsCount: null, bestSessionPublicId: null, gradeOn20: null, medal: null }
const alone = (index: number, given: Partial<SelfPractice> = {}): SelfPractice => ({
  sessionPublicId: `p${index}`,
  exerciseTitle: `Seul ${index}`,
  materialName: "Mathématiques",
  materialCategory: "science",
  completedOn: "2026-12-08",
  gradeOn20: null,
  medal: null,
  ...given,
})
const file = (given: Partial<StudentFileModel> = {}): StudentFileModel => ({
  classroom: { publicId: "c1", name: "Tle D 1" },
  student: { publicId: "s1", displayName: "Koffi Test", contact: "07 •• •• •• 04", photoUrl: null, joinedOn: "2026-09-14" },
  doneCount: 1,
  assignedCount: 2,
  badgeCounts: { bronze: 0, silver: 0, gold: 1, diamond: 0 },
  assignments: [work(1), work(2, { ...undone, status: "overdue" })],
  selfPractice: [alone(1)],
  selfPracticeTotal: 1,
  selfPracticeDays: 30,
  canRemove: true,
  removing: false,
  ...given,
})
const render = (role: Role, given: Partial<StudentFileModel> = {}) => page(<Show file={file(given)} />, { user: user(role) })
const SECTIONS = [
  "student_file_identity",
  "student_file_summary",
  "student_file_assignments",
  "student_file_self_practice",
  "student_file_manage",
]
const sections = SECTIONS.map((id) => `#${id}`).join()

describe("la fiche d'un élève, chez l'enseignant", () => {
  it("identité, chiffres, devoirs, fait seul, gérer", async () => {
    const { attributes, texts, links } = await render("teacher")
    expect(attributes(sections, "id")).toEqual(SECTIONS)
    expect(texts("#student_file_identity")[0]).toContain("07 •• •• •• 04")
    expect(texts("#student_file_counts")).toEqual(["1 fait sur 2"])
    expect(texts("#student_file_summary")[0]).toMatch(/1.*Or.*1 en retard/)
    expect(links("#assignment_a1 a").map(([, href]) => href)).toEqual(["/classrooms/c1/assignments/a1", "/sessions/b1/result"])
    expect(texts("#assignment_a2")[0]).toMatch(/En retard$/)
    expect(links("#student_file_self_practice a").map(([, href]) => href)).toEqual(["/sessions/p1/result"])
  })

  it("chaque exercice fait : sa note, puis sa médaille ; « À refaire » sans note ; jamais de moyenne", async () => {
    const { texts, html } = await render("teacher", {
      assignments: [work(1), work(2, { gradeOn20: null, medal: null })],
      selfPractice: [alone(1), alone(2, { gradeOn20: 11, medal: "bronze" })],
    })
    expect(texts("#assignment_a1")[0]).toMatch(/17\/20\s*Or/)
    expect(texts("#assignment_a2")[0]).toMatch(/À refaire$/)
    expect(texts("#student_file_self_practice li")).toEqual([expect.stringMatching(/À refaire$/), expect.stringMatching(/11\/20\s*Bronze/)])
    expect(html.match(/\/20/g)).toHaveLength(2)
    expect(html).not.toMatch(/moyenne/i)
  })

  it("trois devoirs visibles, la suite derrière « Voir plus »", async () => {
    const { count, texts } = await render("teacher", { assignments: [1, 2, 3, 4, 5].map((index) => work(index)) })
    expect(count("#student_file_assignments li:not([hidden])")).toBe(3)
    expect(texts("#student_file_assignments")[0]).toContain("Voir plus (2)")
  })

  it("sans devoir ni fait seul : ni chiffres, ni section vide", async () => {
    const { attributes } = await render("teacher", {
      assignedCount: 0,
      doneCount: 0,
      assignments: [],
      selfPractice: [],
      selfPracticeTotal: 0,
    })
    expect(attributes(sections, "id")).toEqual(["student_file_identity", "student_file_manage"])
  })

  it("« Retirer » : une confirmation vers la même adresse, déjà ouverte avec ?remove=1 ; rien sans le droit", async () => {
    const closed = await render("teacher")
    expect(closed.attributes('#student_file_manage a[href$="?remove=1"]', "href")).toEqual(["/classrooms/c1/students/s1?remove=1"])
    expect(closed.count("#remove-student-s1[open]")).toBe(0)
    expect(closed.count('#remove-student-s1-form input[name="origin"][value="file"]')).toBe(1)
    expect((await render("teacher", { removing: true })).count("#remove-student-s1[open]")).toBe(1)
    expect((await render("teacher", { canRemove: false })).count("#remove-student-s1")).toBe(0)
  })
})

describe("la fiche d'un élève, chez l'équipe et la direction", () => {
  it("l'équipe : les médailles nommées et comptées sans les paliers à zéro, la date du rendu, gérer", async () => {
    const { texts, count, links } = await render("team", {
      assignments: [work(1, { status: "late" }), work(2, { ...undone, status: "pending" })],
    })
    expect(texts("#student_file_summary li")).toEqual(["Or 1"])
    expect(texts("#assignment_a1")[0]).toMatch(/en retard le/i)
    expect(texts("#assignment_a2")[0]).toContain("Pas encore fait")
    expect(links("#assignment_a1 a").map(([, href]) => href)).toEqual(["/classrooms/c1/assignments/a1", "/sessions/b1/result"])
    expect(count("#student_file_manage")).toBe(1)
  })

  it("B-011 : la direction lit seulement, sans lien vers les pages de l'enseignant ni « Gérer »", async () => {
    const { count, links } = await render("school_admin")
    expect(count("#student_file_manage")).toBe(0)
    expect(count('a[href*="/sessions/"], a[href*="/assignments/"]')).toBe(0)
    expect(links('a[href="/school-admin/classrooms/c1"]')).toEqual([["Tle D 1", "/school-admin/classrooms/c1"]])
  })

  it.each(["team", "school_admin"] as const)("%s : la note puis la médaille de chaque exercice fait", async (role) => {
    const { texts, html } = await render(role, { selfPractice: [alone(1, { gradeOn20: 14, medal: "silver" })] })
    expect(texts("#assignment_a1")[0]).toMatch(/17\/20\s*Or/)
    expect(texts("#student_file_self_practice")[0]).toMatch(/14\/20\s*Argent/)
    expect(html.match(/\/20/g)).toHaveLength(2)
  })

  it("fait seul : la liste coupée le dit ; vides, les deux listes le disent", async () => {
    const cut = await render("team", { selfPracticeTotal: 25 })
    expect(cut.texts("#student_file_self_practice")[0]).toContain("25")
    const empty = await render("team", { assignments: [], selfPractice: [], selfPracticeTotal: 0, assignedCount: 0 })
    expect(empty.count("#student_file_summary")).toBe(0)
    expect(empty.count("#student_file_assignments, #student_file_self_practice")).toBe(2)
  })
})

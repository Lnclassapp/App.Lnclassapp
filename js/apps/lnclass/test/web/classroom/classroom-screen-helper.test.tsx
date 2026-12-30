// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import type { ClassroomAssignmentRow, ClassroomStudentRow } from "#contracts/classroom/classrooms.ts"
import { Row } from "#web/components/screens.tsx"
import { classroomAssignmentRow, classroomStudentRow } from "#web/screens/classroom/classroom-screen-helper.ts"
import { render } from "../communication/support.tsx"

// Le jour du serveur ; l'horloge du téléphone, elle, a trois ans d'avance.
const today = "2026-12-09"
beforeEach(() => vi.useFakeTimers({ toFake: ["Date"], now: new Date("2029-12-09T10:00:00Z") }))
afterEach(() => vi.useRealTimers())

const assignment = (given: Partial<ClassroomAssignmentRow> = {}): ClassroomAssignmentRow => ({
  publicId: "asg1",
  exerciseTitle: "Méiose",
  exerciseType: "fixation",
  materialName: "SVT",
  materialSlug: "svt",
  dueOn: "2026-12-11",
  counts: { done: 10, pending: 30 },
  ...given,
})
const pupil = (given: Partial<ClassroomStudentRow> = {}): ClassroomStudentRow => ({
  publicId: "stu1",
  displayName: "Aya Kouassi",
  photoUrl: null,
  lateCount: 0,
  assignedCount: 2,
  ...given,
})
async function rowOf(props: Parameters<typeof Row>[0]) {
  const row = (await render(<Row {...props} />, { role: "teacher" })).querySelector("li")
  return { id: row?.id, href: row?.querySelector("a")?.getAttribute("href") ?? null, text: row?.textContent ?? "" }
}

it.each([
  ["à rendre : ses copies faites sur l'effectif", {}, true, /10\/40 faits$/, /en retard/],
  ["échu : les copies manquantes en retard", { dueOn: "2026-12-08" }, true, /30 .*retard/, /^$/],
  ["échu, tout rendu : aucun retard", { dueOn: "2026-12-08", counts: { done: 40, pending: 0 } }, true, /40\/40 faits$/, /retard/],
  ["sans droit de suivi : ni lien, ni nombres, ni retard", { dueOn: "2026-12-08", counts: null }, false, /^Méiose/, /\/|retard|faits/],
])("un devoir %s", async (_, given, linked, said, unsaid) => {
  const { id, href, text } = await rowOf(classroomAssignmentRow(assignment(given), "cls1", today))
  expect([id, href]).toEqual(["assignment_asg1", linked ? "/classrooms/cls1/assignments/asg1" : null])
  expect(text).toMatch(said)
  expect(text).not.toMatch(unsaid)
})

it.each([
  ["en retard", { lateCount: 2 }, /2 .*[Ee]n retard$/],
  ["à jour", {}, /^AKAya KouassiÀ jour$/],
  ["sans exercice assigné : aucun état", { assignedCount: 0 }, /^AKAya Kouassi$/],
])("un élève %s", async (_, given, said) => {
  const { id, href, text } = await rowOf(classroomStudentRow(pupil(given), "cls1"))
  expect([id, href]).toEqual(["student_stu1", "/classrooms/cls1/students/stu1"])
  expect(text).toMatch(said)
})

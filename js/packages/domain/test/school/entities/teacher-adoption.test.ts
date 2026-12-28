import { expect, test } from "vitest"
import { AdoptionWindow } from "../../../src/school/entities/adoption-window.ts"
import { TeacherAdoption, type TeacherAdoptionTeacher } from "../../../src/school/entities/teacher-adoption.ts"
import { addDays } from "../../../src/shared/calendar-date.ts"

const TODAY = "2026-12-09"

const teacher = (
  name: string,
  { classrooms = 2, last = null, joined = "2026-09-01" }: { classrooms?: number; last?: string | null; joined?: string } = {},
): TeacherAdoptionTeacher => ({
  publicId: `t-${name}`,
  firstName: name,
  name: `${name} Test`,
  material: "Maths",
  classroomsCount: classrooms,
  lastAssignmentOn: last,
  joinedOn: joined,
})
const adoption = (...teachers: TeacherAdoptionTeacher[]) => TeacherAdoption.call({ teachers, window: AdoptionWindow.ending(TODAY) })

test("un devoir dans la fenêtre vaut adoption, le premier jour comme le dernier", () => {
  expect(adoption(teacher("Awa", { last: "2026-12-03" }), teacher("Bintou", { last: TODAY }))).toEqual({
    total: 2,
    adopted: 2,
    nudges: [],
  })
})

test("un devoir la veille de la fenêtre n'est pas une adoption", () => {
  const awa = teacher("Awa", { last: "2026-12-02" })
  expect(adoption(awa)).toEqual({
    total: 1,
    adopted: 0,
    nudges: [{ kind: "inactive", teacher: awa, gap: { unit: "weeks", count: 1 } }],
  })
})

test("sans enseignant : 0 sur 0, aucun geste", () => {
  expect(adoption()).toEqual({ total: 0, adopted: 0, nudges: [] })
})

test("les inactifs avant les sans-classe, le plus ancien d'abord, « jamais » en tête", () => {
  const { nudges } = adoption(
    teacher("Zita", { classrooms: 0, joined: "2026-10-01" }),
    teacher("Yao", { last: "2026-11-20" }),
    teacher("Xavier", { classrooms: 0, joined: "2026-09-05" }),
    teacher("Wilfried"),
    teacher("Vanessa", { last: "2026-11-01" }),
  )
  expect(nudges.map((nudge) => [nudge.kind, nudge.teacher.firstName])).toEqual([
    ["inactive", "Wilfried"],
    ["inactive", "Vanessa"],
    ["inactive", "Yao"],
    ["without_classroom", "Xavier"],
    ["without_classroom", "Zita"],
  ])
})

test("au même âge, l'ordre du nom, octet par octet comme en Ruby", () => {
  const last = "2026-11-01"
  const { nudges } = adoption(teacher("Zoé", { last }), teacher("Élodie", { last }), teacher("Abel", { last }))
  expect(nudges.map((nudge) => nudge.teacher.firstName)).toEqual(["Abel", "Zoé", "Élodie"])
})

test("sans classe et sans devoir : un geste « sans classe », sans écart", () => {
  expect(adoption(teacher("Awa", { classrooms: 0 })).nudges).toMatchObject([{ kind: "without_classroom", gap: null }])
})

test("un enseignant actif sans classe actuelle n'est pas relancé", () => {
  expect(adoption(teacher("Awa", { classrooms: 0, last: TODAY }))).toMatchObject({ adopted: 1, nudges: [] })
})

test("une classe, jamais de devoir : écart « jamais »", () => {
  expect(adoption(teacher("Awa")).nudges.map((nudge) => nudge.gap)).toEqual([{ unit: "never", count: null }])
})

test.each([
  [7, "weeks", 1],
  [13, "weeks", 1],
  [14, "weeks", 2],
  [21, "weeks", 3],
  [59, "weeks", 8],
  [60, "months", 2],
  [95, "months", 3],
  [400, "months", 13],
])("%i jours se disent en %s : %i", (days, unit, count) => {
  expect(adoption(teacher("Awa", { last: addDays(TODAY, -days) })).nudges.map((nudge) => nudge.gap)).toEqual([{ unit, count }])
})

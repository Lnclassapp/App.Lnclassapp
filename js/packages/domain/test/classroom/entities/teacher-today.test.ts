import { expect, test } from "vitest"
import {
  TeacherToday,
  type TeacherTodayFacts,
  type TeacherTodayOverdue,
  type TeacherTodayQuestion,
  type TeacherTodayRemediation,
} from "../../../src/classroom/entities/teacher-today.ts"
import { addDays } from "../../../src/shared/calendar-date.ts"

const TODAY = "2026-12-09"
const ago = (days: number) => addDays(TODAY, -days)

const question = (number: number, correct: number, answered: number): TeacherTodayQuestion => ({ number, correct, answered })
const chase = (changes: Partial<TeacherTodayOverdue> = {}): TeacherTodayOverdue => ({
  assignmentPublicId: "a1",
  title: "Compter les syllabes",
  dueOn: ago(1),
  missing: 3,
  remindedToday: false,
  ...changes,
})
const remediation = (changes: Partial<TeacherTodayRemediation> = {}): TeacherTodayRemediation => ({
  assignmentPublicId: "r1",
  dueOn: ago(1),
  questions: [question(1, 1, 4), question(2, 2, 4)],
  exercise: true,
  viewedAfterDue: false,
  ...changes,
})
const facts = (changes: Partial<TeacherTodayFacts> = {}): TeacherTodayFacts => ({
  publicId: `c-${changes.name ?? "Tle D"}`,
  name: "Tle D",
  levelShort: "Tle",
  levelSlug: "tle",
  seriesSlug: "d",
  present: 10,
  activeAssignments: 0,
  lastAssignedOn: null,
  overdue: null,
  remediation: null,
  ...changes,
})
const gestures = (...classrooms: TeacherTodayFacts[]) => TeacherToday.gestures({ classrooms, today: TODAY })
const kinds = (changes: Partial<TeacherTodayFacts>) => gestures(facts(changes)).map(({ kind }) => kind)

test("les seuils sont ceux de la documentation", () => {
  expect(TeacherToday).toMatchObject({ ASSIGN_NEXT_AFTER_DAYS: 7, REMEDIATE_MAX_RATE: 50, REMEDIATE_MIN_ANSWERS: 4, WINDOW_DAYS: 14 })
})

test("relancer : un devoir échu que des élèves n'ont pas rendu", () => {
  expect(gestures(facts({ overdue: chase({ missing: 8 }) }))).toEqual([
    {
      kind: "chase",
      classroomPublicId: "c-Tle D",
      classroomName: "Tle D",
      levelShort: "Tle",
      levelSlug: "tle",
      seriesSlug: "d",
      count: 8,
      assignmentPublicId: "a1",
      assignmentTitle: "Compter les syllabes",
      dueOn: ago(1),
      questionNumber: null,
      answered: null,
    },
  ])
})

test.each([
  ["déjà relancé aujourd'hui", { remindedToday: true }, []],
  ["personne ne manque", { missing: 0 }, []],
  ["échu depuis 15 jours", { dueOn: ago(15) }, []],
  ["échu depuis 14 jours", { dueOn: ago(14) }, ["chase"]],
])("relancer : %s", (_title, changes, expected) => {
  expect(kinds({ overdue: chase(changes) })).toEqual(expected)
})

test("remédier : la question la moins réussie, à 50 % au plus sur 4 réponses au moins", () => {
  const questions = [question(1, 4, 4), question(2, 3, 4), question(3, 2, 4), question(4, 2, 4)]
  expect(gestures(facts({ remediation: remediation({ questions }) }))).toMatchObject([
    { kind: "remediate", questionNumber: 3, count: 2, answered: 4 },
  ])
})

test.each([
  ["51 %", { questions: [question(1, 51, 100)] }, []],
  ["50 %", { questions: [question(1, 50, 100)] }, ["remediate"]],
  ["3 réponses", { questions: [question(1, 1, 3)] }, []],
  ["aucun exercice prêt", { exercise: false }, []],
  ["suivi ouvert après l'échéance", { viewedAfterDue: true }, []],
  ["une question sans réponse ne compte pas", { questions: [question(1, 0, 0), question(2, 4, 4)] }, []],
  ["aucune question", { questions: [] }, []],
  ["échu depuis 15 jours", { dueOn: ago(15) }, []],
])("remédier : %s", (_title, changes, expected) => {
  expect(kinds({ remediation: remediation(changes) })).toEqual(expected)
})

test("donner la suite : le nombre est celui des jours depuis le dernier devoir", () => {
  expect(gestures(facts({ lastAssignedOn: ago(9) }))).toMatchObject([{ kind: "assign_next", count: 9 }])
})

test.each([
  ["sept jours", { lastAssignedOn: ago(7) }, ["assign_next"]],
  ["six jours", { lastAssignedOn: ago(6) }, []],
  ["un devoir est actif", { lastAssignedOn: ago(9), activeAssignments: 1 }, []],
  ["classe sans élève", { lastAssignedOn: ago(9), present: 0 }, []],
  ["jamais de devoir : c'est la liste de démarrage", { lastAssignedOn: null }, []],
])("donner la suite : %s", (_title, changes, expected) => {
  expect(kinds(changes)).toEqual(expected)
})

test("un geste par classe : relancer, puis remédier, puis donner la suite", () => {
  const lastAssignedOn = ago(9)
  expect(kinds({ overdue: chase(), remediation: remediation(), lastAssignedOn })).toEqual(["chase"])
  expect(kinds({ remediation: remediation(), lastAssignedOn })).toEqual(["remediate"])
  expect(kinds({ overdue: chase({ remindedToday: true }), lastAssignedOn })).toEqual(["assign_next"])
})

test("tri par genre, puis par ampleur décroissante, puis dans l'ordre reçu", () => {
  const list = gestures(
    facts({ name: "A", lastAssignedOn: ago(8) }),
    facts({ name: "B", lastAssignedOn: ago(20) }),
    facts({ name: "C", remediation: remediation({ questions: [question(2, 1, 4)] }) }),
    facts({ name: "D", overdue: chase({ missing: 2 }) }),
    facts({ name: "E", overdue: chase({ missing: 9 }) }),
    facts({ name: "F", overdue: chase({ missing: 2 }) }),
  )
  expect(list.map(({ classroomName }) => classroomName)).toEqual(["E", "D", "F", "C", "B", "A"])
})

test("aucune classe, aucun geste", () => {
  expect(gestures()).toEqual([])
})

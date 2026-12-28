import { beforeEach, expect, it } from "vitest"
import { AssignmentInput, type AssignmentInputFields } from "../../../src/classroom/dtos/assignment-input.ts"
import { AssignPolicy } from "../../../src/classroom/policies/assign-policy.ts"
import { SetSessionDaysPolicy } from "../../../src/classroom/policies/set-session-days-policy.ts"
import { AssignResource } from "../../../src/classroom/use-cases/assign-resource.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import {
  actor,
  classroom,
  classroomsOf,
  codeOf,
  FakeAssignments,
  FakePushPass,
  FakeSessionDays,
  FakeTransaction,
  refused,
  resolved,
  unwrap,
} from "../fakes.ts"

// Abidjan est à l'heure UTC toute l'année.
const NOW = new Date("2026-09-25T12:00:00Z")
const MONDAY = new Date("2026-10-05T10:00:00Z")
const SIXTH = classroom({ schoolId: 1, id: 3, publicId: "cls6e1", name: "6ème 1", teacherIds: [7, 8], levelId: 6 })
const CLASSROOMS = classroomsOf(
  SIXTH,
  classroom({ schoolId: 1, id: 4, publicId: "clsold", name: "6ème 2", teacherIds: [7], levelId: 6, status: "archived" }),
)
const RESOURCES = [
  resolved(30, "ex-meiose", "Méiose", 6),
  resolved(20, "ex-mitose", "La mitose", 6),
  resolved(21, "ex-brouillon", "Brouillon", 6, { status: "draft" }),
  resolved(31, "ex-orphelin", "Orphelin", 6, { parentsPublished: false }),
  resolved(11, "ex-tle-d", "Génétique Tle D", 13, { courseLevel: { levelId: 13, seriesId: 40 } }),
  resolved(32, "ex-6e-serie", "Série", 6, { courseLevel: { levelId: 6, seriesId: 40 } }),
]
const TEACHER = actor({ userId: 7, role: "teacher", schoolId: 1 })
const COLLEAGUE = actor({ userId: 8, role: "teacher", schoolId: 1 })
const TEAM = actor({ userId: 99, role: "team", teamRole: "content" })
const ALREADY = refused("conflict", { base: ["already_assigned"] })

/** La ligne active, écrite par un autre entre la lecture et l'écriture. */
class RacingAssignments extends FakeAssignments {
  override async activeFor() {
    return null
  }
  override async create() {
    return ALREADY
  }
}

let assignments: FakeAssignments
let sessionDays: FakeSessionDays
let transaction: FakeTransaction
let pushPass: FakePushPass
beforeEach(() => {
  assignments = new FakeAssignments(RESOURCES)
  sessionDays = new FakeSessionDays()
  transaction = new FakeTransaction()
  pushPass = new FakePushPass()
})

type Options = AssignmentInputFields & { actor?: Actor | null; at?: Date }
const assign = (assignableKey: string, { actor: by = TEACHER, at = NOW, ...fields }: Options = {}) =>
  new AssignResource({
    classrooms: CLASSROOMS,
    assignments,
    sessionDays,
    transaction,
    policy: new AssignPolicy(),
    sessionDaysPolicy: new SetSessionDaysPolicy(),
    clock: fixedClock(at),
    pushPass,
  }).call({ actor: by, dto: new AssignmentInput({ classroomPublicId: "cls6e1", assignableType: "Exercise", assignableKey, ...fields }) })
const dueOn = async (key: string, options: Options = {}) => unwrap(await assign(key, options)).assignment.dueOn
const known = () => {
  sessionDays = new FakeSessionDays({ "7:3": [1, 4] })
}
function expectNothingWritten() {
  expect(sessionDays.writes).toEqual([])
  expect(assignments.rows).toEqual([])
}

it("assigne un exercice publié : une ligne active, dont l'auteur est l'utilisateur connecté", async () => {
  const value = unwrap(await assign("ex-meiose", { at: MONDAY, weekdays: ["1", "4"] }))
  expect(value.assignment).toEqual({
    id: 1,
    publicId: "asg1",
    classroomId: 3,
    assignable: RESOURCES[0]?.assignable,
    status: "active",
    assignedById: 7,
    assignedAt: MONDAY,
    archivedAt: null,
    dueOn: "2026-10-08",
    batchPublicId: null,
  })
  expect(value.classroom).toBe(SIXTH)
  expect(assignments.rows).toHaveLength(1)
})

it("une assignation écrite demande un passage de notifications ; un refus ou un doublon, aucun", async () => {
  const days = { at: MONDAY, weekdays: ["1", "4"] }
  unwrap(await assign("ex-meiose", days))
  expect(pushPass.requests).toBe(1)
  expect(codeOf(await assign("ex-meiose", days))).toBe("conflict")
  expect(codeOf(await assign("ex-orphelin", days))).toBe("not_found")
  expect(codeOf(await assign("ex-mitose", { actor: actor({ userId: 50, role: "student" }) }))).toBe("forbidden")
  expect(pushPass.requests).toBe(1)
})

it("l'équipe peut assigner un exercice, sans échéance : elle n'a pas de jours", async () => {
  const { assignment } = unwrap(await assign("ex-mitose", { actor: TEAM, at: MONDAY }))
  expect([assignment.assignable.type, assignment.assignedById, assignment.dueOn]).toEqual(["Exercise", 99, null])
  expect(sessionDays.writes).toEqual([])
})

it("des jours dans le DTO d'un membre de l'équipe : forbidden, rien n'est écrit", async () => {
  expect(codeOf(await assign("ex-mitose", { actor: TEAM, weekdays: ["1", "4"] }))).toBe("forbidden")
  expectNothingWritten()
})

it("B-021 : des jours que la base refuse (enseignement retiré entre-temps) : forbidden, rien n'est assigné", async () => {
  sessionDays.accepts = false
  expect(codeOf(await assign("ex-meiose", { at: MONDAY, weekdays: ["1", "4"] }))).toBe("forbidden")
  expect(assignments.rows).toEqual([])
})

it("lundi 5 octobre, jours cochés lundi et jeudi : jours enregistrés, échéance jeudi 8, dans une transaction", async () => {
  expect(await dueOn("ex-meiose", { at: MONDAY, weekdays: ["1", "4"] })).toBe("2026-10-08")
  expect(sessionDays.writes).toEqual([[7, 3, [1, 4], MONDAY]])
  expect(transaction.calls).toBe(1)
})

it("jours connus : l'échéance se lit sans rien écrire ; jeudi → lundi suivant, dimanche → lundi", async () => {
  known()
  expect(await dueOn("ex-meiose", { at: new Date("2026-10-08T09:00:00Z") })).toBe("2026-10-12")
  expect(await dueOn("ex-mitose", { at: new Date("2026-10-11T09:00:00Z") })).toBe("2026-10-12")
  expect(sessionDays.writes).toEqual([])
})

it("un seul jour, le mercredi, assigné un mercredi : le mercredi suivant (+ 7)", async () => {
  sessionDays = new FakeSessionDays({ "7:3": [3] })
  expect(await dueOn("ex-meiose", { at: new Date("2026-10-07T08:00:00Z") })).toBe("2026-10-14")
})

it("dimanche 11 octobre à 23 h 30 à Abidjan : échéance lundi 12, pas jeudi 15", async () => {
  known()
  expect(await dueOn("ex-meiose", { at: new Date("2026-10-11T23:30:00Z") })).toBe("2026-10-12")
})

it("un enseignant sans jours connus, weekdays absent : invalid sur weekdays, aucune assignation ni jour écrit", async () => {
  expect(await assign("ex-meiose", { at: MONDAY })).toEqual(refused("invalid", { weekdays: ["blank"] }))
  expectNothingWritten()
  expect(transaction.calls).toBe(1)
})

it("weekdays absent mais jours déjà connus : assigné, échéance lue ; l'équipe, sans jours, assigne sans échéance", async () => {
  known()
  expect(await dueOn("ex-meiose", { at: MONDAY })).toBe("2026-10-08")
  expect(await dueOn("ex-mitose", { actor: TEAM, at: MONDAY })).toBeNull()
  expect(sessionDays.writes).toEqual([])
})

it("« Assigner » sans aucun jour coché : invalid sur weekdays, rien n'est écrit", async () => {
  expect(await assign("ex-meiose", { at: MONDAY, weekdays: [""] })).toEqual(refused("invalid", { weekdays: ["blank"] }))
  expectNothingWritten()
})

it("deux enseignants dans la classe : l'échéance suit les jours de l'auteur", async () => {
  sessionDays = new FakeSessionDays({ "7:3": [1, 4], "8:3": [2] })
  expect(await dueOn("ex-meiose", { actor: COLLEAGUE, at: MONDAY })).toBe("2026-10-06")
  expect(await dueOn("ex-mitose", { at: MONDAY })).toBe("2026-10-08")
})

it("déjà assigné, avec des jours cochés : conflict, et les jours ne sont pas écrits", async () => {
  await assign("ex-meiose", { at: MONDAY, weekdays: ["1", "4"] })
  sessionDays.writes.length = 0
  expect(codeOf(await assign("ex-meiose", { at: MONDAY, weekdays: ["1", "4"] }))).toBe("conflict")
  expect(sessionDays.writes).toEqual([])
})

it.each([
  ["Course", "genetique"],
  ["Essential", "mitose"],
  ["ExamSubject", "ex-meiose"],
])("un cours, une fiche ou un type inconnu : invalid sur le type, et rien n'est écrit (%s)", async (assignableType, key) => {
  expect(await assign(key, { assignableType })).toEqual(refused("invalid", { assignable_type: ["inclusion"] }))
  expect(assignments.rows).toEqual([])
})

it("déjà actif : conflict (« Déjà assigné à cette classe ») et rien n'est écrit", async () => {
  known()
  await assign("ex-meiose")
  expect(await assign("ex-meiose")).toEqual(ALREADY)
  expect(assignments.rows).toHaveLength(1)
})

it("une concurrence perdue à l'écriture donne aussi conflict", async () => {
  known()
  assignments = new RacingAssignments(RESOURCES)
  expect(await assign("ex-meiose")).toEqual(ALREADY)
})

it("une concurrence perdue après l'écriture des jours : conflict, rendu après avoir annulé la transaction", async () => {
  assignments = new RacingAssignments(RESOURCES)
  expect(await assign("ex-meiose", { weekdays: ["1", "4"] })).toEqual(ALREADY)
  expect(transaction.calls).toBe(1)
})

it("réassigner après un retrait crée une nouvelle ligne ; l'ancienne reste archivée", async () => {
  known()
  const first = unwrap(await assign("ex-meiose")).assignment
  await assignments.archive({ id: first.id, archivedById: 7, at: NOW })
  const second = unwrap(await assign("ex-meiose")).assignment
  expect(assignments.rows.map(({ status }) => status)).toEqual(["archived", "active"])
  expect(second.publicId).not.toBe(first.publicId)
})

it.each(["inconnu", "ex-brouillon", "ex-orphelin"])("une ressource absente ou non lisible est introuvable (%s)", async (key) => {
  expect(codeOf(await assign(key))).toBe("not_found")
  expect(assignments.rows).toEqual([])
})

it.each(["ex-tle-d", "ex-6e-serie"])("un autre niveau, ou une série que la classe n'a pas : conflict (%s)", async (key) => {
  expect(await assign(key)).toEqual(refused("conflict", { base: ["other_level"] }))
  expect(assignments.rows).toEqual([])
})

it("une classe inconnue est introuvable", async () => {
  expect(codeOf(await assign("ex-meiose", { classroomPublicId: "inconnue" }))).toBe("not_found")
})

it("une classe qu'on n'enseigne pas : forbidden, avant même de lire la ressource ; rien n'est écrit", async () => {
  const stranger = actor({ userId: 9, role: "teacher", schoolId: 1 })
  expect(codeOf(await assign("ex-meiose", { actor: stranger }))).toBe("forbidden")
  expect(codeOf(await assign("inconnu", { actor: stranger }))).toBe("forbidden")
  expect(codeOf(await assign("ex-meiose", { actor: actor({ userId: 7, role: "student" }) }))).toBe("forbidden")
  expect(codeOf(await assign("ex-meiose", { actor: null }))).toBe("forbidden")
  expect(assignments.resolvedKeys).toEqual([])
  expect(assignments.rows).toEqual([])
})

it("une classe archivée : forbidden (classroom_archived)", async () => {
  expect(await assign("ex-meiose", { classroomPublicId: "clsold" })).toEqual(refused("forbidden", { base: ["classroom_archived"] }))
  expect(assignments.rows).toEqual([])
})

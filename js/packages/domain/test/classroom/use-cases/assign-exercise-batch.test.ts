import { beforeEach, describe, expect, it } from "vitest"
import type { Classroom } from "../../../src/classroom/entities/classroom.ts"
import { AssignPolicy } from "../../../src/classroom/policies/assign-policy.ts"
import { SetSessionDaysPolicy } from "../../../src/classroom/policies/set-session-days-policy.ts"
import { AssignExerciseBatch } from "../../../src/classroom/use-cases/assign-exercise-batch.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import {
  actor,
  classroom,
  classroomsOf,
  codeOf,
  FakeAssignments,
  FakeEventLog,
  FakePushPass,
  FakeSessionDays,
  FakeTransaction,
  refused,
  resolved,
  unwrap,
} from "../fakes.ts"

const MONDAY = new Date("2026-10-05T10:00:00Z")
const room = (fields = {}) => classroom({ schoolId: 1, id: 3, publicId: "cls3e1", name: "3e 1", teacherIds: [7], levelId: 9, ...fields })
const THIRD = room()
const CLASSROOMS = [
  THIRD,
  room({ id: 4, publicId: "clsold", name: "3e 2", status: "archived" }),
  room({ id: 5, publicId: "cls3e2", name: "3e 2" }),
]
const RESOURCES = [
  ...Array.from({ length: 12 }, (_, index) => resolved(index + 1, `ex${index + 1}`, `Exercice ${index + 1}`, 9)),
  resolved(40, "ex-brouillon", "Brouillon", 9, { status: "draft" }),
  resolved(41, "ex-orphelin", "Orphelin", 9, { parentsPublished: false }),
  resolved(42, "ex-tle-d", "Tle D", 13, { courseLevel: { levelId: 13, seriesId: 40 } }),
]
const TEACHER = actor({ userId: 7, role: "teacher", schoolId: 1 })
const STRANGER = actor({ userId: 8, role: "teacher", schoolId: 1 })
const TEAM = actor({ userId: 99, role: "team", teamRole: "content" })
const exercises = (count: number) => Array.from({ length: count }, (_, index) => `ex${index + 1}`)

let assignments: FakeAssignments
let sessionDays: FakeSessionDays
let pushPass: FakePushPass
let eventLog: FakeEventLog
beforeEach(() => {
  assignments = new FakeAssignments(RESOURCES)
  sessionDays = new FakeSessionDays({ "7:3": [1, 4], "7:5": [1, 4] })
  pushPass = new FakePushPass()
  eventLog = new FakeEventLog()
})

type Input = Parameters<AssignExerciseBatch["call"]>[0]
const send = (exercisePublicIds: unknown, options: Partial<Input> = {}, classrooms: readonly Classroom[] = CLASSROOMS) =>
  new AssignExerciseBatch({
    classrooms: classroomsOf(...classrooms),
    assignments,
    sessionDays,
    transaction: new FakeTransaction(),
    policy: new AssignPolicy(),
    sessionDaysPolicy: new SetSessionDaysPolicy(),
    clock: fixedClock(MONDAY),
    pushPass,
    eventLog,
  }).call({ actor: TEACHER, classroomPublicId: "cls3e1", exercisePublicIds, ...options })
const keys = (rows: readonly { assignable: { key: string } }[]) => rows.map(({ assignable }) => assignable.key)
const names = (rows: readonly { name: string | null }[]) => rows.map(({ name }) => name)
const batchOf = async (ids: string[], options: Partial<Input> = {}) => unwrap(await send(ids, options)).created[0]?.batchPublicId

describe("envoi", () => {
  it("4 exercices : 4 assignations actives d'un même envoi, échéance au prochain jour de séance, dans l'ordre choisi", async () => {
    const sent = unwrap(await send(["ex3", "ex1", "ex4", "ex2"]))
    expect(keys(sent.created)).toEqual(["ex3", "ex1", "ex4", "ex2"])
    expect(sent.skipped).toEqual([])
    expect(sent.classroom).toBe(THIRD)
    const batchPublicId = sent.created[0]?.batchPublicId
    expect(batchPublicId).toMatch(/^[1-9A-HJ-NP-Za-km-z]{14}$/)
    const shared = { classroomId: 3, status: "active", assignedById: 7, assignedAt: MONDAY, dueOn: "2026-10-08", batchPublicId }
    for (const row of sent.created) expect(row).toMatchObject(shared)
    expect(assignments.batches).toBe(1)
  })

  it("un envoi demande un passage de notifications, une fois ; tout déjà assigné ou refusé : aucun", async () => {
    await send(["ex1", "ex2"])
    expect(pushPass.requests).toBe(1)
    await send(["ex1", "ex2"])
    await send(["ex1"], { actor: STRANGER })
    await send([])
    expect(pushPass.requests).toBe(1)
  })

  it("deux envois n'ont pas le même identifiant d'envoi", async () => {
    expect(await batchOf(["ex1", "ex2"])).not.toBe(await batchOf(["ex3", "ex4"]))
  })

  it("un seul exercice est un envoi d'un exercice", async () => {
    const { created } = unwrap(await send(["ex1"]))
    expect(created).toHaveLength(1)
    expect(created[0]?.batchPublicId).toEqual(expect.any(String))
  })

  it("un exercice déjà assigné à la classe est écarté et nommé, les autres partent", async () => {
    await send(["ex2"])
    const sent = unwrap(await send(["ex1", "ex2", "ex3"]))
    expect(keys(sent.created)).toEqual(["ex1", "ex3"])
    expect(names(sent.skipped)).toEqual(["Exercice 2"])
  })

  it("un exercice disparu à l'écriture : le refus du dépôt est rendu tel quel, jamais « déjà assigné »", async () => {
    const refusal = refused("invalid", { base: ["unknown_exercise"] })
    assignments.createBatch = async () => refusal
    expect(await send(["ex1", "ex2"])).toBe(refusal)
  })

  it("tous déjà assignés : un succès sans assignation créée, les exercices nommés", async () => {
    await send(["ex1", "ex2"])
    const sent = unwrap(await send(["ex1", "ex2"]))
    expect(sent.created).toEqual([])
    expect(names(sent.skipped)).toEqual(["Exercice 1", "Exercice 2"])
  })

  it("10 exercices partent ; 11 : invalid, avant toute lecture et sans rien écrire", async () => {
    expect(unwrap(await send(exercises(10))).created).toHaveLength(10)
    assignments.resolvedKeys.length = 0
    expect(await send(exercises(11))).toEqual(refused("invalid", { base: ["invalid_count"] }))
    expect(assignments.resolvedKeys).toEqual([])
    expect(assignments.rows).toHaveLength(10)
  })

  it("les doublons comptent une fois : 12 identifiants dont 10 distincts partent, une seule assignation chacun", async () => {
    expect(unwrap(await send([...exercises(10), "ex1", "ex2"])).created).toHaveLength(10)
    expect(new Set(keys(assignments.rows)).size).toBe(10)
  })

  it("les espaces sont retirés, les valeurs qui ne sont pas du texte sont ignorées", async () => {
    expect(keys(unwrap(await send([" ex1 ", 12, null, { a: 1 }, ["ex2"], "ex2"])).created)).toEqual(["ex1", "ex2"])
  })
})

describe("jours et échéance", () => {
  it("l'équipe envoie sans échéance : elle n'a pas de jours", async () => {
    expect(unwrap(await send(["ex1"], { actor: TEAM })).created[0]).toMatchObject({ dueOn: null, assignedById: 99 })
  })

  it("l'équipe ne peut pas modifier les jours de séance d'une classe en assignant", async () => {
    expect(codeOf(await send(["ex1"], { actor: TEAM, weekdays: ["2"] }))).toBe("forbidden")
    expect(assignments.rows).toEqual([])
  })

  it("une échéance proposée sans jours pour l'équipe est refusée", async () => {
    expect(await send(["ex1"], { actor: TEAM, expectedDueOn: "2026-10-08" })).toEqual(refused("conflict", { base: ["due_changed"] }))
    expect(assignments.rows).toEqual([])
  })

  it("des jours de séance hors plage empêchent tout envoi", async () => {
    expect(await send(["ex1"], { weekdays: ["7"] })).toEqual(refused("invalid", { weekdays: ["inclusion"] }))
    expect(assignments.rows).toEqual([])
  })

  it("une déclaration retirée avant l'enregistrement des jours empêche tout envoi", async () => {
    sessionDays.accepts = false
    expect(codeOf(await send(["ex1"], { weekdays: ["2"] }))).toBe("forbidden")
    expect(assignments.rows).toEqual([])
    expect(pushPass.requests).toBe(0)
  })

  it.each([
    { cas: "aucun jour", days: {} },
    { cas: "les jours d'un autre enseignant", days: { "8:3": [1] } },
  ])("un enseignant sans jours de séance pour la classe : invalid sur weekdays, rien n'est écrit ($cas)", async ({ days }) => {
    sessionDays = new FakeSessionDays(days)
    expect(await send(["ex1", "ex2"])).toEqual(refused("invalid", { weekdays: ["blank"] }))
    expect(assignments.rows).toEqual([])
  })
})

describe("refus", () => {
  it("un autre enseignant, un élève, un visiteur : forbidden, avant de lire un exercice ; rien n'est écrit", async () => {
    for (const other of [actor({ userId: 9, role: "teacher", schoolId: 1 }), actor({ userId: 7, role: "student" }), null]) {
      expect(codeOf(await send(["ex1", "ex2"], { actor: other }))).toBe("forbidden")
    }
    expect(assignments.rows).toEqual([])
    expect(assignments.resolvedKeys).toEqual([])
  })

  it("un enseignant de la classe dans un autre de ses établissements : le refus dit de changer d'établissement", async () => {
    const elsewhere = actor({ userId: 7, role: "teacher", schoolId: 2 })
    expect(await send(["ex1"], { actor: elsewhere })).toEqual(refused("forbidden", { base: ["other_school"] }))
    expect(assignments.rows).toEqual([])
  })

  it("une classe archivée : forbidden (classroom_archived)", async () => {
    expect(await send(["ex1"], { classroomPublicId: "clsold" })).toEqual(refused("forbidden", { base: ["classroom_archived"] }))
    expect(assignments.rows).toEqual([])
  })

  it("une classe inconnue est introuvable", async () => {
    expect(codeOf(await send(["ex1"], { classroomPublicId: "inconnue" }))).toBe("not_found")
    expect(assignments.rows).toEqual([])
  })

  it.each([[[]], [["", "  "]], [null], ["ex1"]])("aucun exercice, ou seulement des vides : invalid (%j)", async (ids) => {
    expect(await send(ids)).toEqual(refused("invalid", { base: ["invalid_count"] }))
    expect(assignments.rows).toEqual([])
  })

  it("une liste énorme est refusée sans lire un seul exercice", async () => {
    expect(codeOf(await send(Array.from({ length: 5000 }, (_, index) => `x${index}`)))).toBe("invalid")
    expect(assignments.resolvedKeys).toEqual([])
  })

  it.each(["inconnu", "ex-brouillon", "ex-orphelin", "x".repeat(200)])(
    "un identifiant inconnu, non publié, ou dont un parent ne l'est pas : invalid, rien pour les autres (%s)",
    async (bad) => {
      expect(await send(["ex1", bad])).toEqual(refused("invalid", { base: ["unknown_exercise"] }))
      expect(assignments.rows).toEqual([])
    },
  )

  it("un exercice d'un autre niveau que la classe : conflict (other_level), rien n'est écrit pour les autres", async () => {
    expect(await send(["ex1", "ex-tle-d"])).toEqual(refused("conflict", { base: ["other_level"] }))
    expect(assignments.rows).toEqual([])
  })
})

describe("journal", () => {
  it("un devoir donné à deux classes écrit deux assignment_created et un seul active_day de l'enseignant", async () => {
    const first = await batchOf(["ex1", "ex2"])
    const second = await batchOf(["ex1", "ex2"], { classroomPublicId: "cls3e2" })
    const common = { schoolId: 1, userId: 7, role: "teacher", properties: { exercises: 2 } }
    expect(eventLog.named("assignment_created")).toMatchObject([
      { classroomId: 3, dedupKey: `assign:${first}:3`, ...common },
      { classroomId: 5, dedupKey: `assign:${second}:5`, ...common },
    ])
    expect(eventLog.named("active_day")).toMatchObject([{ userId: 7, role: "teacher", schoolId: 1, dedupKey: "active:7:2026-10-05" }])
  })

  it("le nombre d'exercices est celui réellement créé, pas celui demandé", async () => {
    await send(["ex1"])
    await send(["ex1", "ex2"])
    expect(eventLog.named("assignment_created").map(({ properties }) => properties)).toEqual([{ exercises: 1 }, { exercises: 1 }])
  })

  it("un envoi dont tout est déjà assigné, ou refusé, n'écrit rien", async () => {
    await send(["ex1"])
    eventLog.events.length = 0
    await send(["ex1"])
    await send(["ex99"])
    await send(["ex1"], { actor: STRANGER })
    expect(eventLog.events).toEqual([])
  })

  it("l'équipe qui envoie écrit assignment_created mais pas d'active_day d'enseignant", async () => {
    await send(["ex1"], { actor: TEAM })
    expect(eventLog.events.map(({ name }) => name)).toEqual(["assignment_created"])
  })

  it("un journal qui échoue ne fait pas échouer l'envoi", async () => {
    eventLog.failNext = true
    expect(codeOf(await send(["ex1"]))).toBe("ok")
  })
})

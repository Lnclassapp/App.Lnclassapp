import { create, inRollback } from "@lnclass/db/testing"
import { expect, test } from "vitest"
import { AssignmentDue } from "#server/infrastructure/communication/queries/push-candidates/assignment-due.ts"
import { AssignmentNew } from "#server/infrastructure/communication/queries/push-candidates/assignment-new.ts"
import { QuizPrep } from "#server/infrastructure/communication/queries/push-candidates/quiz-prep.ts"
import { PushCandidates } from "#server/infrastructure/communication/queries/push-candidates.ts"
import { classroom, DAY, database, HOUR, leave, MINUTE, queriesOf, update } from "../support.ts"
import { ago, batchId, courseIn, handIn, keys, NOW, sendSheet, session, sole, subscriber, textOf, unreachable, users } from "./support.ts"

database()
const TOMORROW = "2026-11-19"
type Only = { userIds?: number[] }
const due = (only: Only = {}) => new AssignmentDue().for({ now: NOW, ...only })
const quiz = (only: Only = {}) => new QuizPrep().for({ now: NOW, ...only })
const fresh = (only: Only = {}) => new AssignmentNew().for({ now: NOW, ...only })

/** Une classe et un cours de son niveau ; send : un envoi dû demain sauf avis contraire. */
async function world() {
  const own = await classroom()
  const course = await courseIn("Mathématiques", own.level_id)
  const other = await create("courses", { status: "published", material_id: course.material_id })
  const send = (size: number, attributes: Partial<Parameters<typeof sendSheet>[1]> = {}) =>
    sendSheet(size, { classroomId: own.id, courseId: course.id, due_on: TOMORROW, batch_public_id: batchId("LOT"), ...attributes })
  return { classroomId: own.id, course, other, send }
}

test(
  "3 exercices dus demain : un candidat assignment_due, le lien de la feuille, valable jusqu'à 20 h ; pas une interro",
  inRollback(async () => {
    const { classroomId, send } = await world()
    await send(3, { batch_public_id: "AbCdEf12345678" })
    const awa = await subscriber(classroomId)

    expect(sole(await due())).toEqual({
      userId: awa.id,
      motive: "assignment_due",
      objectKey: "assignment_due:AbCdEf12345678",
      url: "/students/classroom#devoir-abcdef12345678",
      variables: { material: "Mathématiques" },
      validUntil: new Date("2026-11-18T20:00:00Z"),
    })
    expect(await quiz()).toEqual([])
  }),
)

test(
  "1 ou 2 exercices dus demain : un candidat quiz_prep avec le nombre, jamais assignment_due ; le texte se compose",
  inRollback(async () => {
    const { classroomId, send } = await world()
    const awa = await subscriber(classroomId)
    await send(1, { batch_public_id: batchId("UN") })
    await send(2, { batch_public_id: batchId("DEUX") })
    await send(3, { batch_public_id: batchId("TROIS") })
    const [single] = await send(1, { batch_public_id: null })

    const found = await quiz()
    expect(keys(found)).toEqual([`quiz_prep:${batchId("DEUX")}`, `quiz_prep:${batchId("UN")}`, `quiz_prep:${single?.public_id}`].sort())
    expect(new Set(users(found))).toEqual(new Set([awa.id]))
    const two = found.filter(({ objectKey }) => objectKey.includes("DEUX"))
    expect(sole(two)).toMatchObject({ motive: "quiz_prep", variables: { material: "Mathématiques", count: 2 } })
    expect(textOf(sole(two))).toBe("Prépare ton interro de Mathématiques de demain : 2 exercices.")
    expect(keys(await due())).toEqual([`assignment_due:${batchId("TROIS")}`])
  }),
)

test(
  "UDR-0013 : seuls les exercices du niveau de l'élève comptent ; une classe d'une autre année donne encore son niveau",
  inRollback(async () => {
    const { classroomId, course, other, send } = await world()
    const awa = await subscriber(classroomId)
    await send(3, { courseId: other.id, batch_public_id: batchId("AUTRE") })
    await send(1, { courseId: other.id, batch_public_id: batchId("SEUL") })
    expect([await due(), await quiz(), await fresh()]).toEqual([[], [], []])

    const mixed = { batch_public_id: batchId("MIX"), assigned_at: ago(HOUR) }
    await send(2, mixed)
    await send(1, { ...mixed, courseId: other.id })
    expect(await due()).toEqual([])
    expect(keys(await quiz())).toEqual([`quiz_prep:${batchId("MIX")}`])
    expect(sole(await fresh())).toMatchObject({ objectKey: `assignment_new:${batchId("MIX")}`, variables: { count: 2 } })

    await update("classrooms", classroomId, { school_year: "2019-2020" })
    await send(3, { courseId: course.id, batch_public_id: batchId("ANCIEN") })
    expect(users(await due())).toEqual([awa.id])
  }),
)

test(
  "une échéance aujourd'hui, après-demain ou absente : rien ; un envoi dû plus tôt n'est plus « demain »",
  inRollback(async () => {
    const { classroomId, send } = await world()
    await subscriber(classroomId)
    await send(3, { due_on: "2026-11-18", batch_public_id: batchId("JOUR") })
    await send(3, { due_on: "2026-11-20", batch_public_id: batchId("APRES") })
    await send(3, { due_on: null, batch_public_id: batchId("SANS") })
    await send(2, { batch_public_id: batchId("DEUXDATES") })
    await send(1, { due_on: "2026-11-18", batch_public_id: batchId("DEUXDATES") })

    expect(await due()).toEqual([])
  }),
)

test(
  "tout rendu : rien ; ni la copie d'un camarade ni un exercice commencé ne comptent",
  inRollback(async () => {
    const { classroomId, send } = await world()
    const [awa, ali] = [await subscriber(classroomId), await subscriber(classroomId)]
    const sent = await send(3)
    for (const each of sent) await handIn(ali.id, each)
    const [first, ...rest] = sent
    if (!first) throw new Error("envoi vide")
    const begun = await session(awa.id, first.assignable_id, { classroom_assignment_id: first.id })
    expect(users(await due())).toEqual([awa.id])

    for (const each of rest) await handIn(awa.id, each)
    expect(users(await due())).toEqual([awa.id])
    await update("exercise_sessions", begun.id, { status: "abandoned" })
    await handIn(awa.id, first)
    expect(await due()).toEqual([])
  }),
)

test(
  "classe quittée, secondaire, archivée ou autre, élève sans classe ou injoignable : rien",
  inRollback(async () => {
    const { classroomId, send } = await world()
    await send(3)
    await send(3, { classroomId: (await classroom()).id, batch_public_id: batchId("AILLEURS") })
    await leave((await subscriber(classroomId)).id)
    const secondary = await subscriber()
    await create("classroom_students", { classroom_id: classroomId, student_id: secondary.id, primary: false, joined_via: "standard" })
    await subscriber((await classroom(null, { status: "archived" })).id)
    await subscriber()
    await unreachable(classroomId)
    expect(await due()).toEqual([])
  }),
)

test(
  "l'assignation archivée ou l'exercice non publié : rien",
  inRollback(async () => {
    const { classroomId, send } = await world()
    await subscriber(classroomId)
    for (const { id } of await send(3, { batch_public_id: batchId("ARCH") }))
      await update("classroom_assignments", id, { status: "archived", archived_at: NOW })
    for (const { assignable_id } of await send(3, { batch_public_id: batchId("DRAFT") }))
      await update("exercises", assignable_id, { status: "draft" })

    expect(await due()).toEqual([])
  }),
)

test(
  "userIds limite les candidats aux élèves donnés",
  inRollback(async () => {
    const { classroomId, send } = await world()
    await send(3, { batch_public_id: batchId("DEVOIR"), assigned_at: ago(HOUR) })
    await send(1, { batch_public_id: batchId("INTERRO") })
    const [awa, ali] = [await subscriber(classroomId), await subscriber(classroomId)]

    expect(users(await due())).toEqual([awa.id, ali.id])
    for (const source of [due, quiz, fresh]) expect(users(await source({ userIds: [ali.id] }))).toContain(ali.id)
    for (const source of [due, quiz, fresh]) expect(users(await source({ userIds: [ali.id] }))).not.toContain(awa.id)
  }),
)

test(
  "assignment_due : six lectures quel que soit le nombre d'élèves et de feuilles",
  inRollback(async () => {
    const { classroomId, send } = await world()
    await subscriber(classroomId)
    await send(3)
    const cost = async () => (await queriesOf(() => due())).statements.length
    const few = await cost()
    for (const name of ["A", "B", "C"]) {
      await subscriber(classroomId)
      await send(3, { batch_public_id: batchId(name) })
    }
    expect(await cost()).toBe(few)
    expect(few).toBeLessThanOrEqual(6)
  }),
)

test(
  "assignment_new : trois exercices donnés il y a 2 h, un seul candidat valable 48 h après l'envoi, branché dans PushCandidates",
  inRollback(async () => {
    const { classroomId, send } = await world()
    const awa = await subscriber(classroomId)
    await send(3, { due_on: null, assigned_at: ago(2 * HOUR) })

    const found = sole(await fresh())
    expect(found).toEqual({
      userId: awa.id,
      motive: "assignment_new",
      objectKey: `assignment_new:${batchId("LOT")}`,
      url: `/students/classroom#devoir-${batchId("LOT").toLowerCase()}`,
      variables: { material: "Mathématiques", count: 3 },
      validUntil: ago(-46 * HOUR),
    })
    expect(textOf(found)).toBe("Ton prof de Mathématiques t'a donné 3 exercices.")
    expect(await new PushCandidates().for({ now: NOW })).toEqual([found])
  }),
)

test(
  "assignment_new : le singulier ; plus de 48 h, dans le futur, élève injoignable ou d'une autre classe : rien",
  inRollback(async () => {
    const { classroomId, send } = await world()
    await send(2, { due_on: null, assigned_at: ago(2 * DAY + MINUTE), batch_public_id: batchId("VIEUX") })
    await send(2, { due_on: null, assigned_at: ago(-MINUTE), batch_public_id: batchId("FUTUR") })
    await unreachable(classroomId)
    await subscriber((await classroom()).id)
    await subscriber(classroomId)
    expect(await fresh()).toEqual([])

    await send(1, { due_on: null, assigned_at: ago(HOUR) })
    expect(textOf(sole(await fresh()))).toBe("Ton prof de Mathématiques t'a donné 1 exercice.")
  }),
)

test(
  "assignment_new : tous rendus, rien ; un seul rendu sur trois, l'envoi annonce les deux qui restent",
  inRollback(async () => {
    const { classroomId, send } = await world()
    const awa = await subscriber(classroomId)
    const all = await send(2, { assigned_at: ago(HOUR), batch_public_id: batchId("DONE") })
    const [first] = await send(3, { assigned_at: ago(HOUR), batch_public_id: batchId("PART") })
    for (const each of [...all, ...(first ? [first] : [])]) await handIn(awa.id, each)

    const left = sole(await fresh())
    expect(left.objectKey).toBe(`assignment_new:${batchId("PART")}`)
    expect(textOf(left)).toBe("Ton prof de Mathématiques t'a donné 2 exercices.")
  }),
)

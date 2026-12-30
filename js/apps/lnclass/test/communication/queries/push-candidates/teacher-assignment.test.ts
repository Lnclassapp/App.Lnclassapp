import { create, inRollback } from "@lnclass/db/testing"
import { expect, test } from "vitest"
import { Announcement } from "#server/infrastructure/communication/queries/push-candidates/announcement.ts"
import { TeacherAssignment } from "#server/infrastructure/communication/queries/push-candidates/teacher-assignment.ts"
import {
  type Classroom,
  classroom,
  database,
  join,
  leave,
  message,
  queriesOf,
  school,
  student,
  teacher,
  teamMember,
  update,
} from "../support.ts"
import { courseIn, NOW, preference, sendSheet, sole, subscribe, textOf, unreachable, users } from "./support.ts"

database()

/** Mercredi 18 novembre 2026. */
const WEDNESDAY = 3
const hour = (hours: number, minutes = 0): Date => new Date(Date.UTC(2026, 10, 18, hours, minutes))
const candidates = (now = hour(10), userIds?: number[]) => new TeacherAssignment().for({ now, ...(userIds && { userIds }) })
const day = (teacherId: number, classroomId: number, weekday = WEDNESDAY) =>
  create("classroom_session_days", { teacher_id: teacherId, classroom_id: classroomId, weekday })

/** Une classe avec un élève, dans l'année en cours. */
async function filled(attributes: Parameters<typeof classroom>[1] = {}, of: Parameters<typeof classroom>[0] = null) {
  const room = await classroom(of, { school_year: "2026-2027", ...attributes })
  await student(room.id)
  return room
}
/** Un enseignant abonné, qui a cours aujourd'hui dans chacune de ses classes. */
async function subscribed(classrooms: Classroom[]) {
  const user = await teacher({ classrooms })
  await subscribe(user.id)
  for (const { id } of classrooms) await day(user.id, id)
  return user
}

test(
  "critère 1 : une classe a cours sans exercice ; à 10 h, 14 h et 19 h, un rappel ouvre les leçons de son niveau",
  inRollback(async () => {
    const level = await create("levels", { slug: "terminale" })
    const series = await create("series", { slug: "serie-d" })
    const yao = await subscribed([await filled({ level_id: level.id, series_id: series.id })])

    for (const at of [10, 14, 19]) {
      const found = sole(await candidates(hour(at)))
      expect(found).toEqual({
        userId: yao.id,
        motive: "teacher_assignment",
        objectKey: `teacher_assignment:2026-11-18:${at}`,
        url: "/courses?level=terminale&series=serie-d",
        variables: { count: 1 },
        validUntil: hour(at + 1),
      })
      expect(textOf(found)).toBe("1 classe a cours aujourd'hui et attend votre exercice.")
    }
    for (const at of [hour(9, 59), hour(11), hour(12, 30), hour(20)]) expect(await candidates(at)).toEqual([])
    // Un passage en retard garde la même clé : l'envoi déjà noté ne repart pas.
    expect(sole(await candidates(hour(10, 45))).objectKey).toBe("teacher_assignment:2026-11-18:10")
  }),
)

test(
  "critère 2 : l'exercice donné aujourd'hui arrête le rappel ; celui d'hier, d'un collègue ou retiré, non",
  inRollback(async () => {
    const room = await filled()
    const yao = await subscribed([room])
    const course = await courseIn("Maths", room.level_id)
    const send = (attributes: Partial<Parameters<typeof sendSheet>[1]>) =>
      sendSheet(1, { classroomId: room.id, courseId: course.id, assigned_by_id: yao.id, assigned_at: hour(8), ...attributes })

    await send({ assigned_at: new Date("2026-11-17T23:59:59Z") })
    await send({ assigned_by_id: (await teacher()).id })
    await send({ status: "archived", archived_at: hour(9), archived_by_id: yao.id })
    expect(users(await candidates())).toEqual([yao.id])

    await send({ assigned_at: hour(0) })
    expect(await candidates()).toEqual([])
  }),
)

test(
  "critère 3 : plusieurs classes sans exercice, de l'établissement ouvert : un seul rappel, avec leur nombre, vers l'accueil",
  inRollback(async () => {
    const lca = await school()
    const rooms = [await filled({}, lca), await filled({}, lca), await filled({}, lca)]
    const yao = await subscribed(rooms)
    const awa = await subscribed([rooms[0] as Classroom])
    expect(users(await candidates())).toEqual([yao.id, awa.id])

    const found = sole(await candidates(hour(14), [yao.id]))
    expect(found).toMatchObject({ url: "/teachers", variables: { count: 3 } })
    expect(textOf(found)).toBe("3 classes ont cours aujourd'hui et attendent votre exercice.")
  }),
)

test(
  "une classe d'un autre établissement que celui ouvert sur le téléphone : le rappel ouvre « Mon compte », où l'on en change",
  inRollback(async () => {
    const level = await create("levels", { slug: "terminale" })
    const [lca, lyb] = [await school(), await school()]
    const [here, there] = [await filled({}, lca), await filled({ level_id: level.id }, lyb)]
    const yao = await teacher({ classrooms: [here, there] })
    await create("teacher_schools", { teacher_id: yao.id, school_id: lyb.id, primary: false })
    await day(yao.id, there.id)
    const phone = await create("sessions", { user_id: yao.id })
    await create("push_subscriptions", { user_id: yao.id, session_id: phone.id })
    const opened = async () => sole(await candidates()).url

    // Session sans choix : l'établissement principal, où cette classe n'est pas.
    expect(await opened()).toBe("/teachers/menu")
    await update("sessions", phone.id, { current_school_id: lyb.id })
    expect(await opened()).toBe("/courses?level=terminale")

    await day(yao.id, here.id)
    expect(sole(await candidates())).toMatchObject({ url: "/teachers/menu", variables: { count: 2 } })
  }),
)

test(
  "critère 4 : un autre jour de cours, aucun jour, un congé, des rappels coupés : rien",
  inRollback(async () => {
    const [thursday, never] = [await filled(), await filled()]
    const yao = await teacher({ classrooms: [thursday, never] })
    await subscribe(yao.id)
    await day(yao.id, thursday.id, 4)
    expect(await candidates()).toEqual([])

    const awa = await subscribed([await filled()])
    expect(users(await candidates())).toEqual([awa.id])
    const { id } = await subscribed([await filled()])
    await preference(id, { turned_off_at: NOW })
    expect(users(await candidates())).toEqual([awa.id])

    await create("school_holidays", { starts_on: "2026-11-18", ends_on: "2026-11-18" })
    expect(await candidates()).toEqual([])
  }),
)

test(
  "un ancien samedi resté en base ne déclenche rien : l'écran de la classe ne le montre plus",
  inRollback(async () => {
    const room = await filled()
    const yao = await teacher({ classrooms: [room] })
    await subscribe(yao.id)
    await day(yao.id, room.id, 6)
    expect(await candidates(new Date("2026-11-21T10:00:00Z"))).toEqual([])
  }),
)

test(
  "une classe archivée, d'une autre année ou sans élève ne compte pas",
  inRollback(async () => {
    const empty = await classroom(null, { school_year: "2026-2027" })
    const gone = await student()
    await join(empty.id, gone.id)
    await leave(gone.id, hour(8))
    await subscribed([await filled({ status: "archived" }), await filled({ school_year: "2025-2026" }), empty])
    expect(await candidates()).toEqual([])
  }),
)

test(
  "l'élève abonné n'a pas ce rappel, l'enseignant abonné n'a pas l'annonce des élèves",
  inRollback(async () => {
    const room = await filled()
    const yao = await subscribed([room])
    await unreachable(room.id)
    const { id } = await student(room.id)
    await subscribe(id)
    await message(await teamMember(), { published_at: hour(9), push_requested: true })

    expect(users(await candidates())).toEqual([yao.id])
    expect(users(await new Announcement().for({ now: hour(10) }))).toEqual([id])
  }),
)

test(
  "trois lectures, quel que soit le nombre d'enseignants",
  inRollback(async () => {
    for (let index = 0; index < 4; index++) await subscribed([await filled(), await filled()])
    const { result, statements } = await queriesOf(() => candidates())
    expect([result.length, statements.length]).toEqual([4, 3])
  }),
)

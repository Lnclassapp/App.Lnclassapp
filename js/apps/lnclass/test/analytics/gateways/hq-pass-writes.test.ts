import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { Assignable } from "@lnclass/domain/classroom/entities/assignable"
import { Classroom } from "@lnclass/domain/classroom/entities/classroom"
import { User } from "@lnclass/domain/identity/entities/user"
import { Drena } from "@lnclass/domain/school/entities/drena"
import { School } from "@lnclass/domain/school/entities/school"
import { SchoolHoliday } from "@lnclass/domain/school/entities/school-holiday"
import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import { newPublicId } from "@lnclass/domain/shared/public-id"
import { afterEach, beforeEach, expect, it } from "vitest"
import { config, configure } from "#server/config.ts"
import { ExerciseSessionRepository } from "#server/infrastructure/assessment/repositories/exercise-session-repository.ts"
import { AssignmentRepository } from "#server/infrastructure/classroom/repositories/assignment-repository.ts"
import { ClassroomRepository } from "#server/infrastructure/classroom/repositories/classroom-repository.ts"
import { MembershipRepository } from "#server/infrastructure/classroom/repositories/membership-repository.ts"
import { SessionDaysRepository } from "#server/infrastructure/classroom/repositories/session-days-repository.ts"
import { TeachingRepository } from "#server/infrastructure/classroom/repositories/teaching-repository.ts"
import { RegistrationRepository } from "#server/infrastructure/identity/repositories/registration-repository.ts"
import { UserRepository } from "#server/infrastructure/identity/repositories/user-repository.ts"
import { DrenaRepository } from "#server/infrastructure/school/repositories/drena-repository.ts"
import { JoinRequestRepository } from "#server/infrastructure/school/repositories/join-request-repository.ts"
import { SchoolHolidayRepository } from "#server/infrastructure/school/repositories/school-holiday-repository.ts"
import { SchoolRepository } from "#server/infrastructure/school/repositories/school-repository.ts"
import { setQueue } from "#server/jobs/runner.ts"
import { at, createExercise, createStudent, createTeacher, join, later } from "../../classroom/repositories/support.ts"
import { withDatabase } from "../../support/index.ts"

withDatabase()

const YEAR = "2026-2027"
let keys: (string | undefined)[] = []
beforeEach(() => {
  configure({ ...config(), hq: { url: "https://hq.test", secret: "s".repeat(32) } })
  setQueue({
    enqueue: async (_name, _payload, options) => {
      keys.push(options?.group?.key)
      return true
    },
  })
})
afterEach(() => {
  setQueue(null)
  configure(null)
})

/** Les passages que cette écriture demande. */
async function passes(write: () => Promise<unknown>): Promise<typeof keys> {
  keys = []
  await write()
  return keys
}
const scenario = (run: (world: { school: { id: number }; level: { id: number }; classroom: { id: number } }) => Promise<void>) =>
  inRollback(async () => {
    const [school, level] = [await create("schools"), await create("levels")]
    await run({ school, level, classroom: await create("classrooms", { school_id: school.id, level_id: level.id, school_year: YEAR }) })
  })

it(
  "un devoir donné",
  scenario(async ({ classroom }) => {
    const repository = new AssignmentRepository()
    const [teacher, exercise] = [await createTeacher(classroom), await createExercise()]
    const give = () =>
      repository.create({
        assignment: {
          classroomId: classroom.id,
          assignable: new Assignable({ type: "Exercise", id: exercise.id, key: exercise.public_id }),
          assignedById: teacher.id,
          assignedAt: at,
          status: "active",
          archivedAt: null,
        },
      })
    expect(await passes(give)).toEqual(["events"])
    expect(await passes(give), "déjà donné").toEqual([])
  }),
)

it(
  "un exercice terminé, en ligne ou hors ligne",
  scenario(async () => {
    const repository = new ExerciseSessionRepository()
    const [student, exercise] = [await createStudent(), await createExercise()]
    const session = await create("exercise_sessions", { student_id: student.id, exercise_id: exercise.id })
    const complete = () => repository.complete({ id: session.id, scorePercent: 50, at })
    expect(await passes(complete)).toEqual(["events"])
    expect(await passes(complete), "déjà terminé").toEqual([])

    const copy = () =>
      repository.recordOfflineCopy({
        session: {
          publicId: newPublicId(),
          studentId: student.id,
          exerciseId: exercise.id,
          status: "completed",
          questionCount: 1,
          answeredCount: 1,
          correctCount: 1,
          progressPercent: 100,
          scorePercent: 100,
          kind: "standard",
          knowledgeGapId: null,
          classroomAssignmentId: null,
          startedAt: at,
          completedAt: later(0, 1),
        },
        attempts: [],
        clientCopyId: "3f2b8a1e-5c4d-4e6f-9a7b-1c2d3e4f5a6b",
        receivedAt: later(0, 2),
      })
    expect(await passes(copy)).toEqual(["events"])
    expect(await passes(copy), "copie déjà reçue").toEqual([])
  }),
)

it(
  "l'enseignement et les jours de séance",
  scenario(async ({ school, classroom }) => {
    const [repository, days] = [new TeachingRepository(), new SessionDaysRepository()]
    const pair = { teacherId: (await createTeacher()).id, classroomId: classroom.id }
    expect(await passes(() => days.replace({ ...pair, weekdays: [1], at })), "pas sa classe").toEqual([])
    expect(await passes(() => repository.declare({ ...pair, at }))).toEqual(["full"])
    expect(await passes(() => repository.declare({ ...pair, at })), "déjà déclaré").toEqual([])
    expect(await passes(() => days.replace({ ...pair, weekdays: [1, 3], at }))).toEqual(["full"])
    expect(await passes(() => repository.withdraw(pair))).toEqual(["full"])
    expect(await passes(() => repository.withdraw(pair)), "déjà retiré").toEqual([])
    await repository.declare({ ...pair, at })
    expect(await passes(() => repository.withdrawAllInSchool({ teacherId: pair.teacherId, schoolId: school.id }))).toEqual(["full"])
  }),
)

it(
  "les adhésions des élèves",
  scenario(async ({ classroom }) => {
    const repository = new MembershipRepository()
    const student = await createStudent()
    const pair = { classroomId: classroom.id, studentId: student.id }
    const add = () => repository.addPrimary({ ...pair, via: "code", at })
    expect(await passes(add)).toEqual(["full"])
    expect(await passes(add), "déjà membre").toEqual([])
    const leave = () => repository.leavePrimary({ studentId: student.id, at: later(1) })
    expect(await passes(leave)).toEqual(["full"])
    expect(await passes(leave), "déjà parti").toEqual([])
    await add()
    const remove = async () => repository.remove({ ...pair, removedById: (await createTeacher()).id, at: later(2) })
    expect(await passes(remove)).toEqual(["full"])
    expect(await passes(remove), "déjà retiré").toEqual([])
    const other = await createStudent()
    await join(classroom, other)
    const leaveAll = () => repository.leaveAll({ studentId: other.id, at: later(1) })
    expect(await passes(leaveAll)).toEqual(["full"])
    expect(await passes(leaveAll), "déjà parti").toEqual([])
  }),
)

it(
  "les classes, mais ni leur lien ni leur code",
  scenario(async ({ school, level, classroom: { id } }) => {
    const repository = new ClassroomRepository()
    const place = { schoolId: school.id, levelId: level.id, schoolYear: YEAR }
    const add = () => repository.create({ classroom: new Classroom({ ...place, name: "Tle D 1" }) })
    expect(await passes(add)).toEqual(["full"])
    expect(await passes(add), "nom pris").toEqual([])
    const generated = [{ ...place, publicId: newPublicId(), name: "Tle D 2", seriesId: null }]
    expect(await passes(() => repository.insertGenerated({ rows: generated, at }))).toEqual(["full"])
    expect(await passes(() => repository.insertGenerated({ rows: [], at }))).toEqual([])
    const rename = () => repository.updateSettings({ id, name: "Tle D 3", maxStudents: 60 })
    expect(await passes(rename)).toEqual(["full"])
    expect(await passes(rename), "rien de changé").toEqual([])
    expect(await passes(() => repository.regenerateLinkAndCode({ id }))).toEqual([])
    expect(await passes(() => repository.rotateLinkToken({ id }))).toEqual([])
    expect(await passes(() => repository.archive({ id, at }))).toEqual(["full"])
    expect(await passes(() => repository.restore({ id, at }))).toEqual(["full"])
    expect(await passes(() => repository.archiveLevel({ ...place, at }))).toEqual(["full"])
    expect(await passes(() => repository.archiveLevel({ ...place, at })), "déjà archivées").toEqual([])
    expect(await passes(() => repository.deleteIfUnused({ id }))).toEqual(["full"])
    expect(await passes(() => repository.deleteIfUnused({ id })), "déjà effacée").toEqual([])
  }),
)

it(
  "les congés",
  inRollback(async () => {
    const repository = new SchoolHolidayRepository()
    const [startsOn, endsOn] = ["2026-10-19" as CalendarDate, "2026-11-01" as CalendarDate]
    let publicId = ""
    const add = async () => {
      const added = await repository.add({ holiday: new SchoolHoliday({ startsOn, endsOn, label: "Toussaint" }) })
      if (added.ok) publicId = added.value.publicId as string
    }
    expect(await passes(add)).toEqual(["full"])
    expect(await passes(() => repository.remove({ publicId }))).toEqual(["full"])
    expect(await passes(() => repository.remove({ publicId })), "déjà retiré").toEqual([])
  }),
)

it(
  "les établissements et les DRENA, mais pas le code de l'établissement",
  inRollback(async () => {
    const [repository, drenas] = [new SchoolRepository(), new DrenaRepository()]
    const drena = await create("drenas", { name: "Abidjan 1" })
    const { id } = await create("schools", { drena_id: drena.id })
    const current = (await repository.findById({ id })) as School
    const rename = (name: string) => () => repository.update({ school: new School({ ...current, name }) })
    expect(await passes(rename(current.name)), "rien de changé").toEqual([])
    expect(await passes(rename("Lycée Moderne"))).toEqual(["full"])
    expect(await passes(() => repository.replaceSchoolCode({ id, schoolCode: "k7m4qz", at }))).toEqual([])
    expect(await passes(() => repository.deleteIfUnreferenced({ id }))).toEqual(["full"])
    expect(await passes(() => repository.deleteIfUnreferenced({ id })), "déjà effacé").toEqual([])

    const saved = (await drenas.findByPublicId({ publicId: drena.public_id })) as Drena
    const renameDrena = () => drenas.update({ drena: new Drena({ ...saved, name: "Abidjan 2" }) })
    expect(await passes(renameDrena)).toEqual(["full"])
    expect(await passes(renameDrena), "rien de changé").toEqual([])
  }),
)

it(
  "le nom et le contact d'un enseignant, ni son PIN ni un élève",
  inRollback(async () => {
    const repository = new UserRepository()
    const rename = (userId: number) => () => repository.updateName({ userId, firstName: "Aya", lastName: "Brou" })
    const { id: userId } = await createTeacher()
    expect(await passes(rename(userId))).toEqual(["full"])
    expect(await passes(rename(userId)), "rien de changé").toEqual([])
    expect(await passes(() => repository.updateContact({ userId, contact: "0700000099" }))).toEqual(["full"])
    expect(await passes(() => repository.updatePin({ userId, pin: "4827" }))).toEqual([])
    expect(await passes(() => repository.anonymize({ userId, firstName: "Compte", lastName: "supprimé", at }))).toEqual(["full"])
    expect(await passes(rename((await createStudent()).id))).toEqual([])
  }),
)

it(
  "l'inscription d'un enseignant, pas celle d'un élève",
  inRollback(async () => {
    const repository = new RegistrationRepository()
    const register = (role: "teacher" | "student", contact: string) => () => {
      const account = { user: new User({ lastName: "Koné", firstName: "Awa", gender: "female", contact, role }), pin: "2468" }
      return role === "teacher" ? repository.createTeacher({ ...account, joinedVia: "standard" }) : repository.createStudent(account)
    }
    expect(await passes(register("teacher", "0100000001"))).toEqual(["full"])
    expect(await passes(register("teacher", "0100000001")), "numéro déjà pris").toEqual([])
    expect(await passes(register("student", "0100000002"))).toEqual([])
  }),
)

it(
  "les établissements d'un enseignant",
  inRollback(async () => {
    const repository = new SchoolRepository()
    const { id: teacherId } = await createTeacher()
    const [first, second] = [await create("schools"), await create("schools")]
    const attach = () => repository.attachTeacher({ teacherId, schoolId: first.id, primary: true, at })
    expect(await passes(attach)).toEqual(["full"])
    expect(await passes(attach), "déjà rattaché").toEqual([])
    const attachSecond = (cap: number) => () => repository.attachTeacherWithinCap({ teacherId, schoolId: second.id, cap, at: later(1) })
    expect(await passes(attachSecond(1)), "plafond atteint").toEqual([])
    expect(await passes(attachSecond(2))).toEqual(["full"])
    const detach = () => repository.detachTeacher({ teacherId, schoolId: first.id })
    expect(await passes(detach)).toEqual(["full"])
    expect(await passes(detach), "déjà détaché").toEqual([])
    const promote = () => repository.promotePrimary({ teacherId })
    expect(await passes(promote)).toEqual(["full"])
    expect(await passes(promote), "déjà principal").toEqual([])
  }),
)

it(
  "une demande de rattachement, quand elle est acceptée",
  inRollback(async () => {
    const repository = new JoinRequestRepository()
    const [teacher, school, team] = [await createTeacher(), await create("schools"), await create("users", { role: "team" })]
    expect(
      await passes(() => repository.create({ teacherId: teacher.id, schoolId: school.id, at, maxPending: 5 })),
      "seulement demandée",
    ).toEqual([])
    const { id } = await db().selectFrom("school_join_requests").select("id").where("teacher_id", "=", teacher.id).executeTakeFirstOrThrow()
    const approve = () => repository.approve({ id, decidedById: team.id, via: "team", at })
    expect(await passes(approve)).toEqual(["full"])
    expect(await passes(approve), "déjà acceptée").toEqual([])
  }),
)

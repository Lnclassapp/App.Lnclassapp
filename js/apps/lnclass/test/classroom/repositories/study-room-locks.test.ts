// Deux gestes au même instant dans une salle d'étude. Hors d'inRollback : un verrou ne se voit qu'entre deux vraies transactions.
import { db, transaction } from "@lnclass/db"
import { create } from "@lnclass/db/testing"
import { SchoolYear } from "@lnclass/domain/classroom/entities/school-year"
import { PrivateStudyRoomPolicy } from "@lnclass/domain/classroom/policies/private-study-room-policy"
import { Actor } from "@lnclass/domain/identity/entities/actor"
import { toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import type { Result } from "@lnclass/domain/shared/result"
import { describe, expect, it, test } from "vitest"
import type { StudyRoomAccess } from "#server/infrastructure/classroom/queries/study-room-access-query.ts"
import { PrivateStudyRoomRepository } from "#server/infrastructure/classroom/repositories/private-study-room-repository.ts"
import { StudyRoomActivityRepository } from "#server/infrastructure/classroom/repositories/study-room-activity-repository.ts"
import { StudyRoomPilotRepository } from "#server/infrastructure/classroom/repositories/study-room-pilot-repository.ts"
import { StudyRoomReportRepository } from "#server/infrastructure/classroom/repositories/study-room-report-repository.ts"
import { race, testDatabase } from "../../crm/repositories/support.ts"
import { at, createStudent, later } from "./support.ts"

testDatabase()

function unwrap<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(`refus inattendu : ${result.code}`)
  return result.value
}

describe("salle privée", () => {
  const rooms = new PrivateStudyRoomRepository()
  const student = async () => new Actor({ userId: (await create("users")).id, role: "student" })

  async function invitation(role: "student" | "teacher") {
    const owner = await student()
    const room = unwrap(await rooms.create({ ownerId: owner.userId, name: "Maths" }))
    const guestName = role === "teacher" ? "Mme Exemple" : null
    const { code, invitation } = unwrap(
      await rooms.issue({
        actor: owner,
        roomId: room.publicId,
        role,
        guestName,
        expiresAt: later(1),
        policy: PrivateStudyRoomPolicy.manage,
      }),
    )
    const revoke = () => rooms.revokeInvitation({ actor: owner, roomId: room.publicId, invitationId: invitation.publicId, at })
    const redeem = (actor: Actor | null = null) => rooms.redeem({ code, actor, at })
    const row = () =>
      db().selectFrom("private_study_room_invitations").selectAll().where("public_id", "=", invitation.publicId).executeTakeFirstOrThrow()
    return { room, revoke, redeem, row }
  }

  it("une invitation d'enseignant ouverte deux fois à la fois ne sert qu'une fois", async () => {
    const { redeem } = await invitation("teacher")
    expect(
      await race(
        () => redeem(),
        () => redeem(),
      ),
    ).toMatchObject([{ ok: true }, { ok: false, code: "not_found" }])
  })

  it("une invitation révoquée pendant qu'on l'ouvre ne sert plus", async () => {
    const { revoke, redeem, row } = await invitation("teacher")
    expect(await race(revoke, () => redeem())).toMatchObject([{ ok: true }, { ok: false, code: "not_found" }])
    expect(await row()).toMatchObject({ revoked_at: at, activated_at: null })
  })

  it("le même élève entre deux fois à la fois : une seule adhésion, aucune erreur", async () => {
    const { room, redeem } = await invitation("student")
    const guest = await student()
    expect(
      await race(
        () => redeem(guest),
        () => redeem(guest),
      ),
    ).toMatchObject([{ ok: true }, { ok: true }])
    const members = await db()
      .selectFrom("private_study_room_memberships")
      .select("student_id")
      .where("private_study_room_id", "=", room.id)
      .execute()
    expect(members).toEqual([{ student_id: guest.userId }])
  })
})

describe("pilote", () => {
  const targets = {
    level: async () => {
      const level = await create("levels")
      return { id: level.id, key: level.slug }
    },
    classroom: async () => {
      const classroom = await create("classrooms", { school_year: SchoolYear.current(toCalendarDate(new Date())) })
      return { id: classroom.id, key: classroom.public_id }
    },
  }

  test.each(["level", "classroom"] as const)("%s ouvert deux fois à la fois : une seule trace", async (scope) => {
    const [admin, { id, key }] = [await create("users", { role: "team" }), await targets[scope]()]
    const open = () => new StudyRoomPilotRepository().set({ scope, key, enabled: true, actorId: admin.id })
    expect(await race(open, open)).toMatchObject([{ ok: true }, { ok: true }])
    const traces = await db()
      .selectFrom("audit_events")
      .select("subject_id")
      .where("action", "=", "study_room.pilot_changed")
      .where("actor_id", "=", admin.id)
      .execute()
    expect(traces.map((trace) => Number(trace.subject_id))).toEqual([id])
  })
})

describe("message", () => {
  const activity = new StudyRoomActivityRepository()

  async function message() {
    const classroom = await create("classrooms", { study_room_pilot: true })
    const [author, reporter, other] = [await createStudent(classroom), await createStudent(classroom), await createStudent(classroom)]
    const moderator = await create("users", { role: "team" })
    const post = await create("study_room_posts", { classroom_id: classroom.id, author_id: author.id, kind: "message", body: "Bonjour" })
    const moderation = { postId: post.id, moderatorId: moderator.id, at }
    const report = (user: { id: number }) => new StudyRoomReportRepository().report({ postId: post.id, reporterId: user.id })
    const reports = () => db().selectFrom("study_room_reports").selectAll().where("study_room_post_id", "=", post.id).execute()
    return { reporter, other, moderation, report, reports }
  }

  it("un message retiré pendant qu'on le signale ne reçoit plus de signalement", async () => {
    const { reporter, moderation, report, reports } = await message()
    const [, second] = await race(
      () => activity.hide(moderation),
      () => report(reporter),
    )
    expect(second).toMatchObject({ ok: false, code: "not_found" })
    expect(await reports()).toEqual([])
  })

  it("un signalement arrivé pendant le traitement est traité avec les autres", async () => {
    const { reporter, other, moderation, report, reports } = await message()
    unwrap(await report(reporter))
    const results = await race(
      () => report(other),
      () => activity.resolveReports({ ...moderation, hide: true }),
    )
    expect(results).toMatchObject([{ ok: true }, { ok: true }])
    expect(await reports()).toMatchObject([{ resolved_at: at }, { resolved_at: at }])
  })
})

test.each(["classrooms", "private_study_rooms"] as const)(
  "%s : une salle supprimée au même instant ne se verrouille plus",
  async (table) => {
    const room =
      table === "classrooms"
        ? await create("classrooms")
        : unwrap(await new PrivateStudyRoomRepository().create({ ownerId: (await create("users")).id, name: "Maths" }))
    const access = { isOfficial: table === "classrooms", room: { id: room.id } } as StudyRoomAccess
    const lock = () => transaction(() => new StudyRoomActivityRepository().lockRoom(access))
    expect(await lock()).toBe(true)
    const [, locked] = await race(() => db().deleteFrom(table).where("id", "=", room.id).execute(), lock)
    expect(locked).toBe(false)
  },
)

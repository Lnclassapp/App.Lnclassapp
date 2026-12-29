import { db, jsonb } from "@lnclass/db"
import { create } from "@lnclass/db/testing"
import type { StudyRoomCompletion } from "@lnclass/domain/classroom/ports/study-room-closing-repository-port"
import { CloseStudyRoomSession } from "@lnclass/domain/classroom/use-cases/close-study-room-session"
import { FreezeStudyRoomSubject } from "@lnclass/domain/classroom/use-cases/freeze-study-room-subject"
import { SaveStudyRoomCopy } from "@lnclass/domain/classroom/use-cases/save-study-room-copy"
import { expect, test } from "vitest"
import { EventLogRepository } from "#server/infrastructure/analytics/repositories/event-log-repository.ts"
import { StudyRoomClosingRepository } from "#server/infrastructure/classroom/repositories/study-room-closing-repository.ts"
import { StudyRoomCopyRepository } from "#server/infrastructure/classroom/repositories/study-room-copy-repository.ts"
import { StudyRoomSubjectRepository } from "#server/infrastructure/classroom/repositories/study-room-subject-repository.ts"
import { testDatabase, untilBlocked } from "../../crm/repositories/support.ts"
import { createStudent, at as ends } from "./support.ts"

// ADR-0153 : l'écriture d'une copie et la clôture prennent le même verrou de séance. Hors transaction de test : chacune a la sienne.
testDatabase()
const clockAt = (seconds: number) => ({ now: () => new Date(ends.getTime() + seconds * 1000) })

/** Une clôture lente : elle a le verrou, puis attend avant de clore. */
class SlowClosing extends StudyRoomClosingRepository {
  readonly held = Promise.withResolvers<void>()
  readonly release = Promise.withResolvers<void>()

  override async close(given: { sessionId: number; at: Date }): Promise<StudyRoomCompletion[]> {
    this.held.resolve()
    await this.release.promise
    return super.close(given)
  }
}

test("une écriture attend tant que la clôture tient le verrou, puis est refusée ; rien n'est enregistré", async () => {
  const classroom = await create("classrooms", { study_room_pilot: true })
  const { id: studentId } = await createStudent(classroom)
  const { id: sessionId } = await create("study_room_sessions", {
    classroom_id: classroom.id,
    organizer_id: studentId,
    starts_at: clockAt(-1800).now(),
    ends_at: ends,
    custom_questions: jsonb([{ type: "written", prompt: "Explique", details: "" }]),
  })
  await create("study_room_participations", { study_room_session_id: sessionId, student_id: studentId })
  const subjects = new StudyRoomSubjectRepository()
  const frozen = await new FreezeStudyRoomSubject({ policy: () => true, subjects, clock: clockAt(-600) }).call({ sessionId, access: null })
  expect(frozen.ok).toBe(true)

  const sessions = new SlowClosing()
  const closing = new CloseStudyRoomSession({ sessions, eventLog: new EventLogRepository(), clock: clockAt(1) }).call({ sessionId })
  await sessions.held.promise
  // Décidée avant l'échéance : seule la clôture passée sous le verrou peut la refuser.
  const writing = new SaveStudyRoomCopy({
    policy: (state) => state.participant,
    copies: new StudyRoomCopyRepository(),
    clock: clockAt(-1),
  }).call({ sessionId, studentId, revision: 1, answers: { q1: "trop tard" } })
  try {
    await untilBlocked()
  } finally {
    sessions.release.resolve()
  }

  expect(await closing).toMatchObject({ ok: true, value: { closedNow: true } })
  expect(await writing).toMatchObject({ ok: false, code: "expired" })
  expect(await db().selectFrom("study_room_copies").selectAll().execute()).toEqual([])
  expect(await db().selectFrom("study_room_sessions").select("closed_at").execute()).toEqual([{ closed_at: ends }])
})

import { db, jsonb } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { expect, it, vi } from "vitest"
import type { IssuedInvitationModel } from "#contracts/classroom/private-study-rooms.ts"
import { createClassroom, joinClassroom } from "../../../catalog/queries/support.ts"
import { type SignedInClient, signInAs } from "../../../support/index.ts"

type Id = { id: number }
export const HOME = "/api/salle-de-revision"
export const JOIN = `${HOME}/rejoindre`
export const PRIVATE = `${HOME}/privees`

/** Un cas, défait à la fin. */
export const test = (title: string, work: () => Promise<void>): void => it(title, inRollback(work))
export const pilotClassroom = (given: Parameters<typeof createClassroom>[0] = {}) => createClassroom({ study_room_pilot: true, ...given })

/** Un élève connecté, dans sa classe s'il en a une. */
export async function studentIn(classroom: Id | null = null, given: Parameters<typeof signInAs>[1] = {}): Promise<SignedInClient> {
  const student = await signInAs("student", given)
  if (classroom) await joinClassroom(classroom, student.user)
  return student
}
export async function teacherIn(classroom: Id & { school_id: number }): Promise<SignedInClient> {
  const teacher = await signInAs("teacher", {}, { schoolId: classroom.school_id })
  await create("teacher_classrooms", { teacher_id: teacher.user.id, classroom_id: classroom.id })
  return teacher
}

/** Une classe du pilote, une élève et sa salle privée. */
export async function privateRoom() {
  const classroom = await pilotClassroom()
  const owner = await studentIn(classroom, { first_name: "Awa", last_name: "Koné" })
  const room = await create("private_study_rooms", { owner_id: owner.user.id, name: "Révision en groupe" })
  return { classroom, owner, room }
}

/** Crée une invitation et rend le code de son lien. */
export async function issue(client: SignedInClient, room: { public_id: string }, role: string, guestName?: string): Promise<string> {
  const body = { role, ...(guestName !== undefined && { guest_name: guestName }) }
  const reply = await client.post<IssuedInvitationModel>(`${PRIVATE}/${room.public_id}/invitations`, body)
  expect([reply.status, reply.headers.get("Cache-Control")]).toEqual([201, "no-store"])
  const code = new URL(reply.json.link).searchParams.get("code")
  if (!code) throw new Error("lien sans code")
  return code
}

export const invitationsOf = ({ id }: Id) =>
  db().selectFrom("private_study_room_invitations").selectAll().where("private_study_room_id", "=", id).orderBy("id").execute()
export const membershipsOf = ({ id }: Id) =>
  db().selectFrom("private_study_room_memberships").selectAll().where("private_study_room_id", "=", id).orderBy("id").execute()

/** Une séance d'une demi-heure qui finit à `ends`, avec une question. */
export const sessionEnding = (ends: Date, given: Parameters<typeof create<"study_room_sessions">>[1]) =>
  create("study_room_sessions", {
    starts_at: new Date(ends.getTime() - 30 * 60_000),
    ends_at: ends,
    custom_questions: jsonb([{ type: "written", prompt: "Explique", details: "" }]),
    ...given,
  })
export const travelTo = (at: Date): void => void vi.useFakeTimers({ toFake: ["Date"], now: at })
/** L'échéance d'une séance : dans trente minutes, à la seconde. */
export const inHalfAnHour = (): Date => new Date(Math.floor(Date.now() / 1000) * 1000 + 30 * 60_000)

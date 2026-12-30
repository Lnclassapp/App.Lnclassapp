import { mkdtemp, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { ClassroomsTable } from "@lnclass/db"
import { db } from "@lnclass/db"
import { create, nextNumber } from "@lnclass/db/testing"
import { SchoolYear } from "@lnclass/domain/classroom/entities/school-year"
import { toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import type { Insertable } from "kysely"
import pg from "pg"
import { afterAll, beforeAll, vi } from "vitest"
import { config, configure } from "#server/config.ts"
import { ProfilePhotoStore } from "#server/infrastructure/identity/repositories/profile-photo-store.ts"
import { AT, person, student } from "../repositories/support.ts"

export { addTeacherSchool, DAY, HOUR, MINUTE, person, schoolAdmin, student, teacher, withDatabase } from "../repositories/support.ts"

type Id = { id: number }

export const ago = (from: Date, milliseconds: number): Date => new Date(from.getTime() - milliseconds)
export const school = (name = `Lycée ${nextNumber()}`, given: { sigle?: string; status?: string; drena_id?: number } = {}) =>
  create("schools", { name, ...given })
export const material = (name = `Matière ${nextNumber()}`, shortname = `M${nextNumber()}`) => create("materials", { name, shortname })

export const classroom = async ({ school: owner, ...given }: Partial<Insertable<ClassroomsTable>> & { school?: Id } = {}) =>
  create("classrooms", {
    school_id: (owner ?? (await school())).id,
    school_year: SchoolYear.current(toCalendarDate(new Date())),
    ...given,
  })

export const joinClassroom = (
  pupil: Id,
  room: Id,
  given: { primary?: boolean; joined_via?: string; joined_at?: Date; left_at?: Date } = {},
) =>
  create("classroom_students", {
    classroom_id: room.id,
    student_id: pupil.id,
    primary: true,
    joined_via: "standard",
    joined_at: AT,
    ...given,
  })

/** Un élève dans cette classe, sa principale. */
export async function pupilOf(room: Id, { joinedVia = "standard", ...given }: Parameters<typeof student>[0] & { joinedVia?: string } = {}) {
  const pupil = await student(given)
  await joinClassroom(pupil, room, { joined_via: joinedVia })
  return pupil
}

export const leaveClassrooms = (pupil: Id) =>
  db().updateTable("classroom_students").set({ left_at: AT }).where("student_id", "=", pupil.id).execute()

export const teach = (user: Id, ...rooms: Id[]) =>
  Promise.all(rooms.map(({ id }) => create("teacher_classrooms", { teacher_id: user.id, classroom_id: id })))

/** Un cours dont l'auteur est de l'équipe : la fabrique en ferait un élève, qui compterait parmi les inscrits. */
export async function course() {
  const author_id = (await person("team")).id
  return { author_id, course_id: (await create("courses", { author_id })).id }
}
export const exercise = async () => create("exercises", await course())

/** Une session terminée, ou commencée sans `completed_at`. */
export const session = (pupil: Id, exercise: Id, at: Date, given: { score_percent?: number; completed_at?: Date } = {}) =>
  create("exercise_sessions", {
    student_id: pupil.id,
    exercise_id: exercise.id,
    question_count: 2,
    started_at: at,
    kind: "standard",
    ...(given.completed_at ? { status: "completed", score_percent: 100, progress_percent: 100 } : { status: "started" }),
    ...given,
  })

/** Les octets d'une photo vont dans un dossier jetable. */
export function withPhotoFolder(): void {
  let root: string
  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), "photos-lectures-"))
    configure({ ...config(), storage: { service: "test", root, bucket: null } })
  })
  afterAll(async () => {
    configure(null)
    await rm(root, { recursive: true, force: true })
  })
}

const PHOTOS = join(import.meta.dirname, "../../../../../../test/fixtures/files/photos")
export async function attachPhoto({ id: userId }: Id, name: "photo.jpg" | "photo.png" = "photo.jpg"): Promise<void> {
  const contentType = name === "photo.jpg" ? "image/jpeg" : "image/png"
  await new ProfilePhotoStore().attach({ userId, data: new Uint8Array(await readFile(join(PHOTOS, name))), contentType })
}

/** Le nombre de requêtes SQL d'un bloc. */
export async function countQueries(block: () => Promise<unknown>): Promise<number> {
  const spy = vi.spyOn(pg.Client.prototype, "query")
  try {
    await block()
    return spy.mock.calls.length
  } finally {
    spy.mockRestore()
  }
}

export function defined<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error("valeur attendue, absente")
  return value
}

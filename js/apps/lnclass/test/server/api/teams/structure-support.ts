import { db } from "@lnclass/db"
import { create } from "@lnclass/db/testing"
import { SchoolYear } from "@lnclass/domain/classroom/entities/school-year"
import { toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import type { FlashKind } from "#server/http/responses.ts"
import { type Reply, signInAs } from "../../../support/index.ts"

type Attributes<T extends Parameters<typeof create>[0]> = Partial<Parameters<typeof create<T>>[1]>

export const YEAR = SchoolYear.current(toCalendarDate(new Date()))
export const daysAgo = (days: number): Date => new Date(Date.now() - days * 86_400_000)

/** 6ème, 5ème et Tle (série D) ; un lycée public à deux cycles, et de quoi y ouvrir des classes. */
export async function structure() {
  const levels = {
    "6eme": await create("levels", { name: "6ème", slug: "6eme", position: 1, cycle: "first" }),
    "5eme": await create("levels", { name: "5ème", slug: "5eme", position: 2, cycle: "first" }),
    tle: await create("levels", { name: "Tle", slug: "tle", position: 7, cycle: "second" }),
  }
  const d = await create("series", { name: "D", slug: "d" })
  await create("level_series", { level_id: levels.tle.id, series_id: d.id })
  const schoolWith = (attributes: Attributes<"schools"> = {}) =>
    create("schools", { name: "Lycée Classique d'Abidjan", school_type: "public", cycle: "both", ...attributes })
  const school = await schoolWith()
  const open = (name: string, level: keyof typeof levels = "6eme", attributes: Attributes<"classrooms"> = {}) =>
    create("classrooms", { school_id: school.id, level_id: levels[level].id, name, school_year: YEAR, ...attributes })
  return { levels, d, school, schoolWith, open }
}

export const enrol = async (classroom: { id: number }, count = 1): Promise<void> => {
  for (let index = 0; index < count; index++) await create("classroom_students", { classroom_id: classroom.id })
}
export const classroomOf = ({ id }: { id: number }) =>
  db().selectFrom("classrooms").selectAll().where("id", "=", id).executeTakeFirstOrThrow()
export const names = async (): Promise<string[]> =>
  (await db().selectFrom("classrooms").select("name").orderBy("name").execute()).map(({ name }) => name)
export const update = (table: "schools" | "classrooms", { id }: { id: number }, values: object) =>
  db().updateTable(table).set(values).where("id", "=", id).execute()
export const audits = () =>
  db().selectFrom("audit_events").select(["action", "actor_id", "subject_type", "subject_id", "metadata"]).orderBy("id").execute()

/** Une direction d'un établissement. */
export async function direction(
  school: { id: number },
  user: Attributes<"users"> = {},
  staff: { joined_via?: string; position?: string; created_at?: Date; archived_at?: Date } = {},
) {
  const account = await create("users", { role: "school_admin", ...user })
  // Une contrainte de la base lie la date de l'archivage et son auteur.
  const archived_by_id = staff.archived_at ? (await create("users", { role: "team" })).id : null
  await create("school_staffs", {
    user_id: account.id,
    school_id: school.id,
    position: "educator",
    joined_via: "invitation",
    archived_by_id,
    ...staff,
  })
  return account
}
export const staffOf = ({ id }: { id: number }) => db().selectFrom("school_staffs").selectAll().where("user_id", "=", id).executeTakeFirst()
export const field = (user: Attributes<"users"> = {}) => signInAs("team", { team_role: "field", ...user })

/** Un membre de l'équipe avant son second facteur : renvoyé à son enrôlement. */
export const TO_SECOND_FACTOR = { status: 200, json: { redirect: "/identity/second-factor/enrollment/new" } }
export const outsiders = { visitor: 401, student: 403, teacher: 403, school_admin: 403 }
/** Un refus : son statut et sa notification ; refresh : la fenêtre se referme et la page se relit. */
export const refusal = (status: number, kind: FlashKind, message: string, refresh = false) => ({
  status,
  json: { flash: { kind, message }, ...(refresh && { refresh }) },
})
export const seen = ({ status, json }: Reply<unknown>) => ({ status, json })

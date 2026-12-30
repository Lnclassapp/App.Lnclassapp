import { db } from "@lnclass/db"
import { create } from "@lnclass/db/testing"

/** Les rattachements d'un enseignant : [établissement, principal], le plus ancien d'abord. */
export async function attachments(teacherId: number): Promise<[number, boolean][]> {
  const rows = await db()
    .selectFrom("teacher_schools")
    .select(["school_id", "primary"])
    .where("teacher_id", "=", teacherId)
    .orderBy("id")
    .execute()
  return rows.map(({ school_id: schoolId, primary }) => [schoolId, primary])
}
export const addSchool = (teacher: { id: number }, school: { id: number }) =>
  create("teacher_schools", { teacher_id: teacher.id, school_id: school.id, primary: false })

/** Le jeton du lien d'un collègue pour son établissement. */
export const schoolTokenOf = async ({ id }: { id: number }): Promise<string> =>
  (await db().selectFrom("teacher_schools").select("invite_token").where("teacher_id", "=", id).executeTakeFirstOrThrow()).invite_token
/** Celui de son parrainage, sans établissement. */
export const referralTokenOf = async ({ id }: { id: number }): Promise<string> =>
  (await db().selectFrom("teacher_profiles").select("referral_token").where("user_id", "=", id).executeTakeFirstOrThrow()).referral_token
export const joinedVia = async ({ id }: { id: number }): Promise<string | null> =>
  (await db().selectFrom("teacher_profiles").select("joined_via").where("user_id", "=", id).executeTakeFirstOrThrow()).joined_via
export const currentSchools = async ({ id }: { id: number }): Promise<(number | null)[]> =>
  (await db().selectFrom("sessions").select("current_school_id").where("user_id", "=", id).orderBy("id").execute()).map(
    (row) => row.current_school_id,
  )
/** L'établissement l'a retiré : il ne peut plus le rejoindre seul. */
export async function detach(teacher: { id: number }, school: { id: number }): Promise<void> {
  const by = await create("users", { role: "school_admin" })
  await create("teacher_school_departures", {
    teacher_id: teacher.id,
    school_id: school.id,
    detached_by_id: by.id,
    detached_at: new Date(),
  })
}

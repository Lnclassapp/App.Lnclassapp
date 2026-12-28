import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { User } from "@lnclass/domain/identity/entities/user"
import type { Result } from "@lnclass/domain/shared/result"
import { verifySync } from "@node-rs/bcrypt"
import { expect, it } from "vitest"
import { RegistrationRepository } from "#server/infrastructure/identity/repositories/registration-repository.ts"
import { AT, count, student, teacher, withDatabase } from "./support.ts"

const repository = new RegistrationRepository()
const PIN = "2468"
const person = (contact: string, attributes: { role: string; teamRole?: string }) =>
  new User({ lastName: "Koné", firstName: "Awa", gender: "female", contact, ...attributes })
const created = async (result: Result<User>) => {
  if (!result.ok) throw new Error(result.code)
  const row = await db().selectFrom("users").selectAll().where("id", "=", result.value.id).executeTakeFirstOrThrow()
  expect(result.value.publicId).toBe(row.public_id)
  return row
}

withDatabase()

it(
  "createStudent crée un compte élève, avec un PIN que Rails sait lire",
  inRollback(async () => {
    const row = await created(await repository.createStudent({ user: person("0101020304", { role: "student" }), pin: PIN }))
    expect(row).toMatchObject({ role: "student", contact: "0101020304", team_role: null, first_name: "Awa", last_name: "Koné" })
    expect(row.pin_digest).toMatch(/^\$2a\$12\$/)
    expect(verifySync(PIN, row.pin_digest)).toBe(true)
  }),
)

it(
  "createSchoolAdmin crée un compte de direction, sans rattachement (ADR-0077)",
  inRollback(async () => {
    const row = await created(await repository.createSchoolAdmin({ user: person("0701020304", { role: "school_admin" }), pin: PIN }))
    expect(row.role).toBe("school_admin")
    expect(await db().selectFrom("school_staffs").selectAll().execute()).toEqual([])
  }),
)

it(
  "un numéro pris est un conflit et laisse la transaction englobante utilisable",
  inRollback(async () => {
    await student({ contact: "0101020304" })
    const result = await repository.createStudent({ user: person("0101020304", { role: "student" }), pin: PIN })
    expect(result).toMatchObject({ code: "conflict", errors: { contact: ["taken"] } })
    expect(await db().selectFrom("users").select("id").where("contact", "=", "0101020304").execute()).toHaveLength(1)
  }),
)

it(
  "createTeacher crée aussi le profil, avec son canal d'arrivée (ADR-0083 §4.2)",
  inRollback(async () => {
    const user = person("0501020304", { role: "teacher" })
    const row = await created(await repository.createTeacher({ user, pin: PIN, joinedVia: "colleague" }))
    expect(row.role).toBe("teacher")
    const profile = await db().selectFrom("teacher_profiles").selectAll().where("user_id", "=", row.id).executeTakeFirstOrThrow()
    expect(profile).toMatchObject({ joined_via: "colleague", onboarding_completed_at: null })
    expect(profile.referral_token).toMatch(/^[0-9a-f]{12}$/)
  }),
)

it(
  "un numéro pris ne crée aucun profil d'enseignant",
  inRollback(async () => {
    await teacher({ contact: "0501020304" })
    const user = person("0501020304", { role: "teacher" })
    expect(await repository.createTeacher({ user, pin: PIN, joinedVia: "standard" })).toMatchObject({ code: "conflict" })
    expect(await count("teacher_profiles")).toBe(1)
  }),
)

it(
  "createFromInvitation crée le compte invité et accepte l'invitation",
  inRollback(async () => {
    const invitation = await create("invitations", { contact: "0701020304", team_role: "content" })
    const user = person("0701020304", { role: "team", teamRole: "content" })
    const row = await created(await repository.createFromInvitation({ user, pin: PIN, invitationId: invitation.id, at: AT }))
    expect(row).toMatchObject({ role: "team", team_role: "content" })
    const accepted = await db().selectFrom("invitations").selectAll().where("id", "=", invitation.id).executeTakeFirstOrThrow()
    expect(accepted).toMatchObject({ accepted_at: AT, accepted_user_id: row.id, updated_at: AT })
  }),
)

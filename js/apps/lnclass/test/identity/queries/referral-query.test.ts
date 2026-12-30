import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { describe, expect, it } from "vitest"
import { ReferralQuery } from "#server/infrastructure/identity/queries/referral-query.ts"
import { addTeacherSchool, countQueries, person, school, teacher, withDatabase } from "./support.ts"

withDatabase()
const query = new ReferralQuery()
const refer = async (referrer: { id: number }) =>
  create("referrals", { referrer_id: referrer.id, referee_id: (await teacher()).id, source: "link" })

describe("ReferralQuery", () => {
  it(
    "ME-26 : l'établissement courant, son lien, le lien de parrainage et le nombre de filleuls, sans le code ; deux requêtes",
    inRollback(async () => {
      const lycee = await school("Lycée Classique d'Abidjan")
      const user = await teacher({ school: lycee })
      await refer(user)
      await refer(user)
      await refer(await teacher())
      const { invite_token } = await db()
        .selectFrom("teacher_schools")
        .select("invite_token")
        .where("teacher_id", "=", user.id)
        .executeTakeFirstOrThrow()
      const { referral_token } = await db()
        .selectFrom("teacher_profiles")
        .select("referral_token")
        .where("user_id", "=", user.id)
        .executeTakeFirstOrThrow()

      expect(await query.call({ teacherId: user.id, schoolId: lycee.id })).toStrictEqual({
        schoolName: "Lycée Classique d'Abidjan",
        schoolToken: invite_token,
        referralToken: referral_token,
        referredCount: 2,
      })
      expect(await countQueries(() => query.call({ teacherId: user.id, schoolId: lycee.id }))).toBe(2)
    }),
  )

  it(
    "ME-26 : dans son second établissement, le lien est celui de cet établissement",
    inRollback(async () => {
      const user = await teacher()
      const second = await school("Collège Saint-Michel")
      const { invite_token } = await addTeacherSchool(user, second)
      expect(await query.call({ teacherId: user.id, schoolId: second.id })).toMatchObject({
        schoolName: "Collège Saint-Michel",
        schoolToken: invite_token,
      })
    }),
  )

  it(
    "ME-26 : deux enseignants du même établissement ont chacun leurs liens",
    inRollback(async () => {
      const lycee = await school()
      const teachers = [await teacher({ school: lycee }), await teacher({ school: lycee })]
      const links = await Promise.all(
        teachers.map(({ id }) =>
          db()
            .selectFrom("teacher_schools")
            .innerJoin("teacher_profiles", "teacher_profiles.user_id", "teacher_schools.teacher_id")
            .where("teacher_schools.teacher_id", "=", id)
            .select(["invite_token as schoolToken", "referral_token as referralToken"])
            .executeTakeFirstOrThrow(),
        ),
      )
      const shared = await Promise.all(teachers.map(({ id }) => query.call({ teacherId: id, schoolId: lycee.id })))
      expect(shared).toMatchObject(links)
    }),
  )

  it(
    "rien à partager : établissement d'un autre, enseignant sans établissement ou sans profil",
    inRollback(async () => {
      const lycee = await school()
      await teacher({ school: lycee })
      expect(await query.call({ teacherId: (await teacher()).id, schoolId: lycee.id })).toBeNull()
      expect(await query.call({ teacherId: (await teacher({ school: null })).id, schoolId: null })).toBeNull()
      const withoutProfile = await person("teacher")
      await addTeacherSchool(withoutProfile, lycee, { primary: true })
      expect(await query.call({ teacherId: withoutProfile.id, schoolId: lycee.id })).toBeNull()
    }),
  )

  it(
    "le nom du parrain, pour le bandeau de l'inscription",
    inRollback(async () => {
      const awa = await teacher({ first_name: "Awa", last_name: "Traoré" })
      expect(await query.referrerName({ userId: awa.id })).toBe("Awa Traoré")
      expect(await query.referrerName({ userId: null })).toBeNull()
      expect(await query.referrerName({ userId: 0 })).toBeNull()
    }),
  )
})

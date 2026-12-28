import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { InviteLink } from "@lnclass/domain/identity/ports/invite-link-repository-port"
import { expect, it } from "vitest"
import { InviteLinkRepository } from "#server/infrastructure/identity/repositories/invite-link-repository.ts"
import { AT, addTeacherSchool, teacher, withDatabase } from "./support.ts"

const repository = new InviteLinkRepository()
const resolve = (token: string) => repository.resolve({ token })
const schoolToken = async (user: { id: number }, school: { id: number }) =>
  (
    await db()
      .selectFrom("teacher_schools")
      .select("invite_token")
      .where("teacher_id", "=", user.id)
      .where("school_id", "=", school.id)
      .executeTakeFirstOrThrow()
  ).invite_token
const sponsorToken = async (user: { id: number }) =>
  (await db().selectFrom("teacher_profiles").select("referral_token").where("user_id", "=", user.id).executeTakeFirstOrThrow())
    .referral_token

withDatabase()

it(
  "ME-26 : le lien d'un collègue pour un établissement, principal ou non, donne cet établissement",
  inRollback(async () => {
    const [a, b] = [await create("schools"), await create("schools")]
    const user = await teacher({ school: a })
    await addTeacherSchool(user, b)
    for (const school of [a, b]) {
      const link = await resolve(await schoolToken(user, school))
      expect(link).toEqual(new InviteLink({ schoolId: school.id, schoolActive: true, channel: "colleague", referrerId: user.id }))
      expect(link?.isValid).toBe(true)
    }
  }),
)

it(
  "ME-27 : le lien de parrainage n'a pas d'établissement, nomme le collègue et est valide",
  inRollback(async () => {
    const user = await teacher()
    const link = await resolve(await sponsorToken(user))
    const expected = { schoolId: null, schoolActive: false, channel: "colleague", referrerId: user.id, sponsor: true } as const
    expect(link).toEqual(new InviteLink(expected))
    expect(link?.isValid).toBe(true)
  }),
)

it(
  "les jetons de direction et d'équipe donnent l'établissement et leur canal, sans parrain",
  inRollback(async () => {
    const school = await create("schools")
    const link = (channel: "direction" | "team") => new InviteLink({ schoolId: school.id, schoolActive: true, channel, referrerId: null })
    expect(await resolve(school.direction_invite_token)).toEqual(link("direction"))
    expect(await resolve(school.team_invite_token)).toEqual(link("team"))
  }),
)

it(
  "un jeton inconnu est null ; le lien d'un établissement quitté est inconnu",
  inRollback(async () => {
    const user = await teacher()
    const { id, invite_token } = await addTeacherSchool(user, await create("schools"))
    await db().deleteFrom("teacher_schools").where("id", "=", id).execute()
    expect(await resolve("ffffffffffff")).toBeNull()
    expect(await resolve(invite_token)).toBeNull()
  }),
)

it(
  "un collègue anonymisé : son lien d'établissement et son parrainage sont invalides",
  inRollback(async () => {
    const school = await create("schools")
    const user = await teacher({ school })
    await db().updateTable("users").set({ anonymized_at: AT }).where("id", "=", user.id).execute()
    const [schoolLink, sponsorLink] = [await resolve(await schoolToken(user, school)), await resolve(await sponsorToken(user))]
    const nowhere = { schoolId: null, schoolActive: false, channel: "colleague" } as const
    expect(schoolLink).toEqual(new InviteLink({ ...nowhere, referrerId: user.id }))
    expect(sponsorLink).toEqual(new InviteLink({ ...nowhere, referrerId: null, sponsor: true }))
    expect([schoolLink?.isValid, sponsorLink?.isValid]).toEqual([false, false])
  }),
)

it(
  "un établissement qui n'est pas actif donne un lien invalide, qui que ce soit qui invite",
  inRollback(async () => {
    const closed = await create("schools", { status: "inactive" })
    const user = await teacher({ school: closed })
    for (const token of [await schoolToken(user, closed), closed.direction_invite_token, closed.team_invite_token])
      expect(await resolve(token), token).toMatchObject({ schoolId: closed.id, schoolActive: false, isValid: false })
  }),
)

it(
  "un jeton commun à plusieurs tables : le collègue, puis son parrainage, puis la direction, puis l'équipe",
  inRollback(async () => {
    const token = "abcdefabcdef"
    const direction = await create("schools", { direction_invite_token: token })
    const team = await create("schools", { team_invite_token: token })
    const user = await teacher()
    await db().updateTable("teacher_schools").set({ invite_token: token }).where("teacher_id", "=", user.id).execute()
    await db().updateTable("teacher_profiles").set({ referral_token: token }).where("user_id", "=", user.id).execute()
    expect(await resolve(token)).toMatchObject({ channel: "colleague", sponsor: false })
    await db().updateTable("teacher_schools").set({ invite_token: "cccccccccccc" }).where("teacher_id", "=", user.id).execute()
    expect(await resolve(token)).toMatchObject({ channel: "colleague", sponsor: true })
    await db().updateTable("teacher_profiles").set({ referral_token: "aaaaaaaaaaaa" }).where("user_id", "=", user.id).execute()
    expect(await resolve(token)).toMatchObject({ channel: "direction", schoolId: direction.id })
    await db().updateTable("schools").set({ direction_invite_token: "bbbbbbbbbbbb" }).where("id", "=", direction.id).execute()
    expect(await resolve(token)).toMatchObject({ channel: "team", schoolId: team.id })
  }),
)

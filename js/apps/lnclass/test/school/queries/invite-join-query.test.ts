import { db } from "@lnclass/db"
import { describe, expect, it } from "vitest"
import { InviteJoinQuery } from "#server/infrastructure/school/queries/invite-join-query.ts"
import { attach, database, drena, type Id, inRollback, school, teacher, update } from "./support.ts"

database()

const read = (token: string, { id }: Id) => new InviteJoinQuery().call({ token, teacherId: id })
const NOTHING = { schoolPublicId: null, schoolName: null, drenaName: null, channel: null, inviter: null }

async function setup() {
  const here = await school({ drena_id: (await drena("Abidjan 1")).id, name: "Lycée Moderne de Cocody" })
  const card = { schoolPublicId: here.public_id, schoolName: "Lycée Moderne de Cocody", drenaName: "Abidjan 1" }
  return { here, card, reader: await teacher() }
}

// Rails n'a pas de test de cette lecture ; ses branches sont prouvées ici.
describe("InviteJoinQuery", () => {
  it(
    "un lien de la direction ou de l'équipe : à confirmer, sans inviteur",
    inRollback(async () => {
      const { here, card, reader } = await setup()
      expect(await read(here.direction_invite_token, reader)).toEqual({ ...card, state: "confirm", channel: "direction", inviter: null })
      expect(await read(here.team_invite_token, reader)).toMatchObject({ state: "confirm", channel: "team" })
    }),
  )

  it(
    "le lien d'un collègue porte son nom",
    inRollback(async () => {
      const { here, card, reader } = await setup()
      const colleague = await teacher({ school: null, first_name: "Awa", last_name: "Koné" })
      const { invite_token } = await attach(colleague, here, { primary: true })
      const row = await read(invite_token, reader)
      expect(row).toMatchObject({ ...card, state: "confirm", channel: "colleague" })
      expect(row.inviter).toContain("Awa")
    }),
  )

  it(
    "déjà rattaché, ou trois établissements : dit, l'appartenance d'abord",
    inRollback(async () => {
      const { here, reader } = await setup()
      for (const _ of [1, 2]) await attach(reader, await school())
      expect((await read(here.team_invite_token, reader)).state).toBe("limit")
      const { state } = await read((await firstSchool(reader)).team_invite_token, reader)
      expect(state).toBe("already")
    }),
  )

  it(
    "le lien de parrainage, un jeton inconnu ou un établissement inactif ne montrent rien",
    inRollback(async () => {
      const { here, reader } = await setup()
      const { referral_token } = await db()
        .selectFrom("teacher_profiles")
        .where("user_id", "=", (await teacher()).id)
        .select("referral_token")
        .executeTakeFirstOrThrow()
      expect(await read(referral_token, reader)).toEqual({ ...NOTHING, state: "sponsor" })
      expect(await read("inconnu", reader)).toEqual({ ...NOTHING, state: "invalid" })
      await update("schools", here.id, { status: "inactive" })
      expect(await read(here.team_invite_token, reader)).toEqual({ ...NOTHING, state: "invalid" })
    }),
  )
})

const firstSchool = ({ id }: Id) =>
  db()
    .selectFrom("teacher_schools")
    .innerJoin("schools", "schools.id", "teacher_schools.school_id")
    .where("teacher_schools.teacher_id", "=", id)
    .select("schools.team_invite_token")
    .executeTakeFirstOrThrow()

import { create, inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import { AccountLookupQuery } from "#server/infrastructure/identity/queries/account-lookup-query.ts"
import { PhotoVersions } from "#server/infrastructure/identity/queries/photo-versions.ts"
import {
  attachPhoto,
  classroom,
  leaveClassrooms,
  person,
  pupilOf,
  student,
  teach,
  teacher,
  withDatabase,
  withPhotoFolder,
} from "./support.ts"

withDatabase()
withPhotoFolder()
const lookup = (contact: string | null, viewerId = 0) => new AccountLookupQuery().call({ contact, viewerId })

it(
  "un élève se trouve par son numéro exact, sous toute forme, avec sa classe ; la ligne ne porte ni numéro ni id",
  inRollback(async () => {
    const awa = await pupilOf(await classroom({ name: "6ème 2" }), { contact: "0511223344", first_name: "Awa", last_name: "Koné" })
    for (const typed of ["0511223344", "05 11 22 33 44", "+225 0511223344", "00225 05.11.22.33.44"]) {
      expect(await lookup(typed)).toStrictEqual({
        publicId: awa.public_id,
        displayName: "Awa Koné",
        role: "student",
        teamRole: null,
        classroomName: "6ème 2",
        secondFactorConfirmed: false,
        ownAccount: false,
        photoVersion: null,
      })
    }
  }),
)

it(
  "un élève sorti de sa classe, et un enseignant, n'ont pas de classe",
  inRollback(async () => {
    const room = await classroom()
    await leaveClassrooms(await pupilOf(room, { contact: "0100000001" }))
    await teach(await teacher({ contact: "0500000002" }), room)

    expect(await lookup("0100000001")).toMatchObject({ role: "student", classroomName: null })
    expect(await lookup("0500000002")).toMatchObject({ role: "teacher", classroomName: null })
  }),
)

it(
  "un membre de l'équipe : son sous-rôle, et si son second facteur est confirmé",
  inRollback(async () => {
    const member = await person("team", { team_role: "content", contact: "0700000003" })
    const pending = await person("team", { team_role: "field", contact: "0700000004" })
    await create("totp_credentials", { user_id: member.id, confirmed_at: new Date() })
    await create("totp_credentials", { user_id: pending.id, confirmed_at: null })

    expect(await lookup("0700000003")).toMatchObject({ role: "team", teamRole: "content", secondFactorConfirmed: true, ownAccount: false })
    expect(await lookup("0700000004")).toMatchObject({ teamRole: "field", secondFactorConfirmed: false })
    expect(await lookup("0700000003", member.id)).toMatchObject({ ownAccount: true })
  }),
)

it(
  "un numéro inconnu, partiel, mal formé ou vide ne rend rien",
  inRollback(async () => {
    await student({ contact: "0511223344" })
    for (const typed of ["0511223345", "051122334", "05112233", "0811223344", "", null])
      expect(await lookup(typed), String(typed)).toBeNull()
  }),
)

it("un compte avec photo donne la version de sa photo (ADR-0060)", async () => {
  const awa = await student({ contact: "0511223344" })
  await attachPhoto(awa)
  const version = (await PhotoVersions.for({ userIds: [awa.id] })).get(awa.id)

  expect(version).toEqual(expect.any(String))
  expect((await lookup("0511223344"))?.photoVersion).toBe(version)
})

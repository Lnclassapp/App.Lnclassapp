import { inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import routes from "#server/api/teams/school-staff-restorations.routes.ts"
import { expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"
import { auditsOf } from "../identity/support.ts"
import { daysAgo, direction, field, outsiders, refusal, seen, staffOf, structure } from "./structure-support.ts"

withDatabase()
testApp(routes)

type Target = { public_id: string }
const path = (school: Target, user: Target) => `/api/teams/schools/${school.public_id}/staff/${user.public_id}/restoration` as const
const restored = (name: string) => ({
  status: 200,
  json: { flash: { kind: "notice", message: `${name} est de nouveau dans la direction.` } },
})

async function setup() {
  const { school, schoolWith } = await structure()
  const kofi = await direction(school, { first_name: "Kofi", last_name: "Yao" }, { joined_via: "code" })
  const aya = await direction(school, { first_name: "Aya", last_name: "Koné" }, { joined_via: "code", archived_at: daysAgo(2) })
  const intact = async (user = aya) => {
    expect((await staffOf(user))?.archived_at).not.toBeNull()
    expect(await auditsOf("school_staff.restored")).toEqual([])
  }
  return { school, schoolWith, kofi, aya, intact }
}

it(
  "ID-19 : la troisième par le code revient dans « Direction », tracé",
  inRollback(async () => {
    const { school, aya } = await setup()
    await direction(school, {}, { joined_via: "code" })
    const admin = await signInAs("team")
    expect(seen(await admin.post(path(school, aya)))).toEqual(restored("Aya Koné"))
    expect((await staffOf(aya))?.archived_at).toBeNull()
    expect(await auditsOf("school_staff.restored")).toMatchObject([
      { actor_id: admin.user.id, subject_type: "User", subject_id: aya.id, metadata: { school_id: school.id, joined_via: "code" } },
    ])
  }),
)

it(
  "ID-20 : 3 actives par le code : 409 et le plafond ; une invitée se restaure",
  inRollback(async () => {
    const { school, aya, intact } = await setup()
    for (let index = 0; index < 2; index++) await direction(school, {}, { joined_via: "code" })
    const awa = await direction(school, { first_name: "Awa", last_name: "Diallo" }, { archived_at: daysAgo(1) })
    const member = await field()
    expect(seen(await member.post(path(school, aya)))).toEqual(
      refusal(409, "alert", "Les 3 places de direction par le code sont prises : retirez d'abord un compte."),
    )
    await intact()
    expect(seen(await member.post(path(school, awa)))).toEqual(restored("Awa Diallo"))
  }),
)

it(
  "ED-25 : l'ancien chef ne revient pas tant qu'un autre chef est actif : 409",
  inRollback(async () => {
    const { school, intact } = await setup()
    const former = await direction(school, {}, { position: "head", archived_at: daysAgo(2) })
    await direction(school, {}, { position: "head" })
    expect(seen(await (await signInAs("team")).post(path(school, former)))).toEqual(
      refusal(409, "alert", "Cet établissement a déjà un chef d'établissement actif. Changez d'abord une fonction."),
    )
    await intact(former)
  }),
)

it(
  "ID-21 : hors de l'équipe, membre « contenu » ou second facteur non vérifié : refusé, rien n'est écrit",
  inRollback(async () => {
    const { school, aya, intact } = await setup()
    await expectRights(`POST ${path(school, aya)}`, { ...outsiders, team: 200 })
    await expectRights(`POST ${path(school, aya)}`, { teacher: 403, school_admin: 403 }, { options: { schoolId: school.id } })
    const content = await signInAs("team", { team_role: "content" })
    expect(seen(await content.post(path(school, aya)))).toEqual(refusal(403, "alert", "Vous ne pouvez pas retirer ce compte."))
    const unverified = await signInAs("team", {}, { isVerified: false })
    expect(await unverified.post(path(school, aya))).toMatchObject({ status: 401, json: { redirect: "/second-factor/new" } })
    await intact()
  }),
)

it(
  "déjà active, d'un autre établissement ou établissement inconnu : 404, rien n'est écrit",
  inRollback(async () => {
    const { school, schoolWith, kofi, aya, intact } = await setup()
    const zadi = await direction(await schoolWith(), {}, { archived_at: daysAgo(1) })
    const admin = await signInAs("team")
    for (const target of [path(school, kofi), path(school, zadi), path({ public_id: "inconnu" }, aya)])
      expect(seen(await admin.post(target))).toEqual(refusal(404, "alert", "Introuvable."))
    await intact()
    await intact(zadi)
  }),
)

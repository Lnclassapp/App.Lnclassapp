import { inRollback } from "@lnclass/db/testing"
import { expect, it } from "vitest"
import routes from "#server/api/teams/school-staff-positions.routes.ts"
import { clientFor, expectRights, signInAs, testApp, withDatabase } from "../../../support/index.ts"
import { auditsOf, refused } from "../identity/support.ts"
import { daysAgo, direction, field, outsiders, seen, staffOf, structure } from "./structure-support.ts"

withDatabase()
testApp(routes)

type Target = { public_id: string }
const path = (school: Target, user: Target) => `/api/teams/schools/${school.public_id}/staff/${user.public_id}/position` as const
const UNKNOWN = { public_id: "inconnu" }

async function setup() {
  const { school, schoolWith } = await structure()
  const kone = await direction(school, { first_name: "Awa", last_name: "Koné" }, { position: "secretary" })
  const yao = await direction(school, { first_name: "Kofi", last_name: "Yao" }, { position: "head" })
  const intact = async () => {
    expect((await staffOf(kone))?.position).toBe("secretary")
    expect(await auditsOf("school_staff.position_set")).toEqual([])
  }
  return { school, schoolWith, kone, yao, intact, url: path(school, kone) }
}

it(
  "la fenêtre : le nom, le type d'établissement et la fonction actuelle",
  inRollback(async () => {
    const { school, kone, url } = await setup()
    expect(seen(await (await field()).get(`${url}/edit`))).toEqual({
      status: 200,
      json: {
        schoolPublicId: school.public_id,
        schoolType: "public",
        publicId: kone.public_id,
        displayName: "Awa Koné",
        position: "secretary",
      },
    })
  }),
)

it(
  "ED-23 : la secrétaire devient éducatrice, tracé",
  inRollback(async () => {
    const { school, kone, url } = await setup()
    const member = await field()
    expect(seen(await member.patch(url, { position: "educator" }))).toEqual({
      status: 200,
      json: { flash: { kind: "notice", message: "La fonction de Awa Koné est enregistrée." } },
    })
    expect((await staffOf(kone))?.position).toBe("educator")
    expect(await auditsOf("school_staff.position_set")).toMatchObject([
      { actor_id: member.user.id, subject_id: kone.id, metadata: { school_id: school.id, from: "secretary", to: "educator" } },
    ])
  }),
)

it(
  "ED-24 : un second chef actif, ou aucune fonction : 422 sous le groupe",
  inRollback(async () => {
    const { url, intact } = await setup()
    const member = await field()
    refused(await member.patch(url, { position: "head" }), { position: ["Cet établissement a déjà un chef d'établissement actif."] })
    for (const body of [{ position: "" }, {}]) {
      const reply = await member.patch(url, body)
      expect([400, 422]).toContain(reply.status)
      if (reply.status === 422) refused(reply, { position: ["Choisissez une fonction."] })
    }
    await intact()
  }),
)

it(
  "un membre « contenu » reçoit 403, même pour un établissement inconnu ; hors de l'équipe aussi",
  inRollback(async () => {
    const { kone, url, intact } = await setup()
    await expectRights(`GET ${url}/edit`, { ...outsiders, team: 200 })
    await expectRights(`PATCH ${url}`, { ...outsiders, team: 200 }, { body: { position: "educator" } })
    const content = await signInAs("team", { team_role: "content" })
    for (const reply of [await content.get(`${path(UNKNOWN, kone)}/edit`), await content.patch(url, { position: "educator" })])
      expect(reply.status).toBe(403)
    await intact()
  }),
)

it(
  "ED-21, ED-22 : une direction ne change jamais une fonction, la sienne comprise",
  inRollback(async () => {
    const { kone, yao, url, intact } = await setup()
    for (const [author, position] of [
      [kone, "head"],
      [yao, "educator"],
    ] as const)
      expect((await (await clientFor(author)).patch(url, { position })).status).toBe(403)
    await intact()
  }),
)

it(
  "une direction d'un autre établissement, ou retirée, est introuvable",
  inRollback(async () => {
    const { school, schoolWith, kone, intact } = await setup()
    const other = await direction(await schoolWith(), {}, { position: "secretary" })
    const gone = await direction(school, {}, { archived_at: daysAgo(1) })
    const member = await field()
    for (const target of [path(school, other), path(school, gone), path(UNKNOWN, kone)]) {
      expect((await member.get(`${target}/edit`)).status).toBe(404)
      expect((await member.patch(target, { position: "educator" })).status).toBe(404)
    }
    expect((await staffOf(other))?.position).toBe("secretary")
    await intact()
  }),
)

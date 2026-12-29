import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { failure } from "@lnclass/domain/shared/result"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { StageModel } from "#contracts/teams/crm/stages.ts"
import type { UsageModel } from "#contracts/teams/crm/usages.ts"
import owners from "#server/api/teams/crm/owners.routes.ts"
import stages from "#server/api/teams/crm/stages.routes.ts"
import usages from "#server/api/teams/crm/usages.routes.ts"
import { AccountRepository } from "#server/infrastructure/crm/repositories/account-repository.ts"
import { account, classroom, daysAgo, exercised, pupil, TODAY } from "../../../../crm/queries/support.ts"
import { expectRights, signInAs, testApp, withDatabase } from "../../../../support/index.ts"
import { audits, invalid, modelOf, said, teamOnly } from "../taxonomy-support.ts"

withDatabase()
testApp([stages, owners, usages])
beforeEach(() => void vi.useFakeTimers({ now: new Date(`${TODAY}T12:00:00Z`), toFake: ["Date"] }))
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const CONFLICT = "Quelqu'un vient de modifier cette école, réessayez."
const content = () => create("users", { role: "team", team_role: "content" })
const attachTeacher = async (school_id: number) => {
  const { id: teacher_id } = await create("users", { role: "teacher" })
  await create("teacher_schools", { teacher_id, school_id, primary: true })
}

async function world() {
  const school = await create("schools", { name: "Lycée Classique" })
  const field = await signInAs("team", { team_role: "field", first_name: "Awa", last_name: "Koné" })
  const at = `/api/teams/schools/${school.public_id}` as const
  return {
    school,
    field,
    at,
    panel: () => modelOf<StageModel>(field, `${at}/stage`),
    saved: () => db().selectFrom("crm_accounts").selectAll().where("school_id", "=", school.id).executeTakeFirst(),
    setStage: (stage: string, lost_reason?: string) => field.patch(`${at}/stage`, { stage, lost_reason }),
    assign: (owner_public_id: string) => field.patch(`${at}/owner`, { owner_public_id }),
  }
}

describe("droits", () => {
  it(
    "CA-01 : admin et field seuls ; rien ne change pour les autres",
    inRollback(async () => {
      const { at, saved } = await world()
      const member = await signInAs("team", { team_role: "content" })
      for (const [route, status] of [
        [`GET ${at}/stage`, 200],
        [`PATCH ${at}/stage`, 422],
        [`GET ${at}/owner/edit`, 200],
        [`PATCH ${at}/owner`, 200],
        [`GET ${at}/usage`, 200],
      ] as const) {
        await expectRights(route, teamOnly(status), { body: {} })
        const [verb, path = ""] = route.split(" ")
        const reply = verb === "GET" ? member.get(path) : member.patch(path, { stage: "demo_done", owner_public_id: member.user.public_id })
        expect((await reply).status, route).toBe(403)
      }
      expect(await saved()).toBeUndefined()
    }),
  )

  it(
    "une école inconnue : 404 partout",
    inRollback(async () => {
      const { field } = await world()
      const at = "/api/teams/schools/nope"
      for (const path of ["stage", "owner/edit", "usage"]) expect((await field.get(`${at}/${path}`)).status, path).toBe(404)
      expect((await field.patch(`${at}/stage`, { stage: "demo_done" })).status).toBe(404)
      expect((await field.patch(`${at}/owner`, { owner_public_id: field.user.public_id })).status).toBe(404)
    }),
  )
})

describe("« Étape et responsable »", () => {
  it(
    "une école jamais suivie : Prospect, aucun responsable",
    inRollback(async () => {
      const { school, field, panel } = await world()
      expect(await panel()).toEqual({
        schoolPublicId: school.public_id,
        stage: "prospect",
        ownerName: null,
        ownerUnavailable: false,
        members: [{ publicId: field.user.public_id, name: "Awa Koné" }],
        values: { stage: "prospect", lost_reason: null, owner_public_id: "" },
      })
    }),
  )

  it(
    "l'étape affichée vient de l'usage ; celle du formulaire reste l'étape saisie",
    inRollback(async () => {
      const { school, panel } = await world()
      await account(school.id, { stage: "demo_done" })
      await attachTeacher(school.id)
      expect(await panel()).toMatchObject({ stage: "registered", values: { stage: "demo_done" } })
    }),
  )

  it(
    "CA-04 : une école « Perdue » où un élève a travaillé il y a 3 jours est montrée « Active »",
    inRollback(async () => {
      const { school, panel } = await world()
      await account(school.id, { stage: "lost", lost_reason: "price" })
      const { id } = await pupil((await classroom(school)).id, { joinedAt: daysAgo(20) })
      await exercised(id, 3)
      expect(await panel()).toMatchObject({ stage: "active", values: { stage: "lost", lost_reason: "price" } })
    }),
  )

  it(
    "un responsable à qui l'on ne peut plus rien confier est indisponible, et jamais nommé",
    inRollback(async () => {
      const { school, panel } = await world()
      const gone = await create("users", { role: "team", team_role: "field", anonymized_at: new Date() })
      await account(school.id, { owner_id: gone.id })
      expect(await panel()).toMatchObject({ ownerName: null, ownerUnavailable: true, values: { owner_public_id: "" } })
    }),
  )

  it(
    "CA-07 : l'étape et le responsable se changent ; le journal d'audit garde les deux gestes",
    inRollback(async () => {
      const { school, field, panel, saved, setStage, assign } = await world()
      expect(await setStage("demo_done")).toMatchObject(said("Étape mise à jour"))
      expect(await assign(field.user.public_id)).toMatchObject(said("Responsable mis à jour"))
      expect(await saved()).toMatchObject({ stage: "demo_done", owner_id: field.user.id })
      expect(await panel()).toMatchObject({ stage: "demo_done", ownerName: "Awa Koné", values: { owner_public_id: field.user.public_id } })
      const subject = { actor_id: field.user.id, subject_type: "School", subject_id: school.id }
      expect(await audits()).toEqual([
        { ...subject, action: "crm.owner_changed", metadata: { from: null, to: field.user.id } },
        { ...subject, action: "crm.stage_changed", metadata: { from: "prospect", to: "demo_done", lost_reason: null } },
      ])
    }),
  )

  it(
    "CA-06 : « Perdue » veut un motif, dit sous le champ ; avec lui, il est gardé et montré",
    inRollback(async () => {
      const { panel, saved, setStage } = await world()
      expect(await setStage("lost", "")).toMatchObject(invalid({ lost_reason: ["est obligatoire pour une école perdue"] }))
      expect(await setStage("lost", "ennui")).toMatchObject(invalid({ lost_reason: ["n'est pas un motif connu"] }))
      expect(await saved()).toBeUndefined()
      expect(await audits()).toEqual([])
      expect((await setStage("lost", "price")).status).toBe(200)
      expect(await panel()).toMatchObject({ stage: "lost", values: { stage: "lost", lost_reason: "price" } })
    }),
  )

  it(
    "une étape calculée ou inconnue ne se saisit pas",
    inRollback(async () => {
      const { saved, setStage } = await world()
      for (const stage of ["active", "registered", "nope"])
        expect(await setStage(stage), stage).toMatchObject(invalid({ stage: ["n'est pas une étape que l'on peut saisir"] }))
      expect(await saved()).toBeUndefined()
    }),
  )

  it(
    "CA-08 : un membre « content » ou inconnu est refusé, le responsable ne change pas ; personne : il est retiré",
    inRollback(async () => {
      const { school, field, saved, assign } = await world()
      await account(school.id, { owner_id: field.user.id })
      const refusal = invalid({ owner_public_id: ["n'est pas un membre à qui l'on peut confier une école"] })
      expect(await assign((await content()).public_id)).toMatchObject(refusal)
      expect(await assign("unknown-public")).toMatchObject(refusal)
      expect((await saved())?.owner_id).toBe(field.user.id)
      expect(await audits()).toEqual([])
      expect((await assign("")).status).toBe(200)
      expect((await saved())?.owner_id).toBeNull()
    }),
  )

  it(
    "l'adresse du formulaire du responsable ramène à la fiche de l'école",
    inRollback(async () => {
      const { school, field, at } = await world()
      expect((await field.get(`${at}/owner/edit`)).json).toEqual({ redirect: `/teams/schools/${school.public_id}` })
    }),
  )

  it(
    "R2 : deux premières écritures en même temps : la seconde le dit, sans rien écrire",
    inRollback(async () => {
      const { field, saved, setStage, assign } = await world()
      vi.spyOn(AccountRepository.prototype, "save").mockResolvedValue(failure("conflict", { base: ["write_failed"] }))
      expect(await setStage("demo_done")).toMatchObject(invalid({ base: [CONFLICT] }))
      expect(await assign(field.user.public_id)).toMatchObject(invalid({ base: [CONFLICT] }))
      expect(await saved()).toBeUndefined()
      expect(await audits()).toEqual([])
    }),
  )
})

it(
  "l'usage : jamais pour une école vide, puis les comptes, les élèves actifs et les jours depuis la dernière activité",
  inRollback(async () => {
    const { school, field, at } = await world()
    const usage = () => modelOf<UsageModel>(field, `${at}/usage`)
    expect(await usage()).toEqual({ accountsCount: 0, activeStudentsCount: 0, daysSinceActivity: null })
    await attachTeacher(school.id)
    expect(await usage()).toMatchObject({ accountsCount: 1, daysSinceActivity: null })
    const student = await pupil((await classroom(school)).id, { joinedAt: daysAgo(20) })
    await exercised(student.id, 3)
    expect(await usage()).toEqual({ accountsCount: 2, activeStudentsCount: 1, daysSinceActivity: 3 })
    await exercised(student.id, 0)
    expect(await usage()).toMatchObject({ daysSinceActivity: 0 })
  }),
)

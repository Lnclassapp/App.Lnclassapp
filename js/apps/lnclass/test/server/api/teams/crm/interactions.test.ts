import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { failure } from "@lnclass/domain/shared/result"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { InteractionFormModel } from "#contracts/teams/crm/dictations.ts"
import type { InteractionsModel } from "#contracts/teams/crm/interactions.ts"
import interactions from "#server/api/teams/crm/interactions.routes.ts"
import { FollowUpRepository } from "#server/infrastructure/crm/repositories/follow-up-repository.ts"
import { contact, dayOf, interaction, TODAY } from "../../../../crm/queries/support.ts"
import { expectRights, signInAs, testApp, withDatabase } from "../../../../support/index.ts"
import { invalid, modelOf, said, teamOnly } from "../taxonomy-support.ts"

withDatabase()
testApp(interactions)
beforeEach(() => void vi.useFakeTimers({ now: new Date(`${TODAY}T12:00:00Z`), toFake: ["Date"] }))
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const noted = () => db().selectFrom("crm_interactions").selectAll().orderBy("id").execute()
const followUps = () => db().selectFrom("crm_follow_ups").selectAll().orderBy("id").execute()

async function world() {
  const school = await create("schools")
  const field = await signInAs("team", { team_role: "field", first_name: "Awa", last_name: "Koné" })
  const path = `/api/teams/schools/${school.public_id}/interactions` as const
  const body = {
    kind: "call",
    outcome: "positive",
    occurred_at: "2026-11-04T09:30",
    note: "Directrice intéressée",
    next_step: "Envoyer la plaquette",
    create_follow_up: "0",
    follow_up_due_on: dayOf(3),
  }
  return {
    school,
    field,
    path,
    body,
    note: (given: Record<string, unknown> = {}) => field.post(path, { ...body, ...given }),
    journal: (query = "") => modelOf<InteractionsModel>(field, `${path}${query}`),
    past: async (count: number) => {
      for (let hour = 0; hour < count; hour++)
        await interaction(school.id, {
          author_id: field.user.id,
          note: `echange ${hour}`,
          occurred_at: new Date(Date.UTC(2026, 9, 1, hour)),
        })
    },
  }
}

describe("le journal", () => {
  it(
    "CA-11 : du plus récent au plus ancien, chacun avec son auteur ; un ancien membre n'est plus nommé",
    inRollback(async () => {
      const { school, field, journal } = await world()
      expect(await journal()).toEqual({ schoolPublicId: school.public_id, page: 1, hasOlder: false, interactions: [] })
      const gone = await create("users", { role: "team", team_role: "field", anonymized_at: new Date() })
      const at = (day: number) => new Date(Date.UTC(2026, 9, day))
      await interaction(school.id, { author_id: gone.id, occurred_at: at(1), outcome: "negative" })
      await interaction(school.id, {
        author_id: field.user.id,
        occurred_at: at(3),
        outcome: "positive",
        source: "dictation",
        next_step: "Rappeler",
        note: "<script>",
      })
      expect((await journal()).interactions).toEqual([
        {
          kind: "call",
          outcome: "positive",
          isDictated: true,
          authorName: "Awa Koné",
          occurredAt: "2026-10-03T00:00:00.000Z",
          contactName: null,
          nextStep: "Rappeler",
          note: "<script>",
        },
        expect.objectContaining({ outcome: "negative", isDictated: false, authorName: null }),
      ])
    }),
  )

  it(
    "20 par page : la suite est annoncée quand il en reste ; un multiple exact n'en annonce pas ; une page folle est bornée",
    inRollback(async () => {
      const { journal, past } = await world()
      await past(20)
      expect(await journal()).toMatchObject({ page: 1, hasOlder: false })
      await past(5)
      const first = await journal()
      expect([first.interactions.length, first.hasOlder]).toEqual([20, true])
      const second = await journal("?page=2")
      expect([second.page, second.interactions.length, second.hasOlder]).toEqual([2, 5, false])
      for (const [page, read] of [
        ["abc", 1],
        ["-3", 1],
        ["2x", 2],
        ["99999999", 10_000],
      ] as const)
        expect((await journal(`?page=${page}`)).page, page).toBe(read)
    }),
  )

  it(
    "CA-02 : admin et field seuls ; une école inconnue : 404 ; aucune adresse ne modifie ni ne supprime (CA-12)",
    inRollback(async () => {
      const { field, path, body } = await world()
      await expectRights(`GET ${path}`, teamOnly(200))
      await expectRights(`GET ${path}/new`, teamOnly(200))
      await expectRights(`POST ${path}`, teamOnly(422), { body: { kind: "call" } })
      const member = await signInAs("team", { team_role: "content" })
      for (const reply of [member.get(path), member.get(`${path}/new`), member.post(path, body)]) expect((await reply).status).toBe(403)
      const nowhere = "/api/teams/schools/unknown-public/interactions"
      for (const reply of [field.get(nowhere), field.get(`${nowhere}/new`), field.post(nowhere, body)])
        expect((await reply).status).toBe(404)
      for (const reply of [field.patch(`${path}/x`, body), field.delete(`${path}/x`), field.get(`${path}/x/edit`)])
        expect((await reply).status).toBe(404)
      expect(await noted()).toEqual([])
    }),
  )
})

describe("« Noter un échange »", () => {
  it(
    "le formulaire vide : maintenant, la relance dans 3 jours, les contacts actifs de l'école",
    inRollback(async () => {
      const { school, field, path } = await world()
      const { public_id } = await contact(school.id, "Mme Kouassi", "director")
      await contact(school.id, "Retirée", "director", { archived_at: new Date() })
      expect(await modelOf<InteractionFormModel>(field, `${path}/new`)).toEqual({
        schoolPublicId: school.public_id,
        values: {
          source: "manual",
          kind: null,
          outcome: null,
          contact_name: null,
          contact_public_id: null,
          next_step: null,
          note: null,
          occurred_at: `${TODAY}T12:00`,
          create_follow_up: false,
          follow_up_due_on: dayOf(3),
        },
        contacts: [{ publicId: public_id, name: "Mme Kouassi" }],
      })
    }),
  )

  it(
    "CA-11 : l'échange et la relance sont écrits ; sa raison est la prochaine étape",
    inRollback(async () => {
      const { school, field, note } = await world()
      expect(await note({ create_follow_up: "1" })).toMatchObject(said("Échange noté"))
      const [kept] = await noted()
      expect(kept).toMatchObject({
        school_id: school.id,
        author_id: field.user.id,
        kind: "call",
        outcome: "positive",
        occurred_at: new Date("2026-11-04T09:30:00Z"),
        source: "manual",
        next_step: "Envoyer la plaquette",
        note: "Directrice intéressée",
      })
      expect(await followUps()).toMatchObject([
        { assignee_id: field.user.id, due_on: dayOf(3), reason: "Envoyer la plaquette", interaction_id: kept?.id },
      ])
    }),
  )

  it(
    "sans case cochée, aucune relance ; un interlocuteur libre et une dictée sont gardés",
    inRollback(async () => {
      const { note } = await world()
      await note({ contact_name: "Le censeur", source: "dictation" })
      expect(await noted()).toMatchObject([{ contact_name: "Le censeur", contact_id: null, source: "dictation" }])
      expect(await note({ source: "robot" })).toMatchObject(invalid({ source: ["n'est pas valide"] }))
      expect(await noted()).toHaveLength(1)
      expect(await followUps()).toEqual([])
    }),
  )

  it(
    "un contact choisi est lié, son nom passe avant le nom tapé",
    inRollback(async () => {
      const { school, note } = await world()
      const { id, public_id } = await contact(school.id, "Mme Kouassi", "director")
      await note({ contact_public_id: public_id, contact_name: "Autre" })
      expect(await noted()).toMatchObject([{ contact_id: id, contact_name: "Mme Kouassi" }])
    }),
  )

  it(
    "I-1 : un contact retiré, d'une autre école ou inconnu est refusé",
    inRollback(async () => {
      const { school, note } = await world()
      const archived = await contact(school.id, "Mme Kouassi", "director", { archived_at: new Date() })
      const other = await contact((await create("schools")).id, "Mme Autre", "director")
      for (const contact_public_id of [archived.public_id, other.public_id, "unknown"])
        expect(await note({ contact_public_id })).toMatchObject(invalid({ contact_public_id: ["n'est pas valide"] }))
      expect(await noted()).toEqual([])
    }),
  )

  it(
    "une date vide vaut maintenant ; sans prochaine étape, la relance a sa raison par défaut ; une trop longue est refusée",
    inRollback(async () => {
      const { note } = await world()
      expect((await note({ occurred_at: "", next_step: " ", create_follow_up: "1" })).status).toBe(200)
      expect((await noted())[0]?.occurred_at).toEqual(new Date(`${TODAY}T12:00:00Z`))
      expect((await followUps())[0]?.reason).toBe("Relancer l'école")
      expect(await note({ next_step: "x".repeat(201), create_follow_up: "1" })).toMatchObject(invalid({ next_step: ["n'est pas valide"] }))
      expect(await noted()).toHaveLength(1)
    }),
  )

  it(
    "R2 : une date illisible se dit sous son champ ; comme en Ruby, le 30 février déborde sur mars",
    inRollback(async () => {
      const { note } = await world()
      for (const occurred_at of ["pas une date", "2026-13-45T99:99", "2026-11-04T25:00"])
        expect(await note({ occurred_at }), occurred_at).toMatchObject(invalid({ occurred_at: ["date illisible"] }))
      expect(await noted()).toEqual([])
      await note({ occurred_at: "2026-02-30T08:00" })
      expect(await noted()).toMatchObject([{ occurred_at: new Date("2026-03-02T08:00:00Z") }])
    }),
  )

  it.each([
    ["2026-11-04T09:00+02:00", "2026-11-04T07:00:00Z"],
    ["2026-11-03T22:15-0530", "2026-11-04T03:45:00Z"],
  ])("comme en Ruby, le décalage horaire de %s est retiré", (occurred_at, saved) =>
    inRollback(async () => {
      const { note } = await world()
      expect((await note({ occurred_at })).status).toBe(200)
      expect(await noted()).toMatchObject([{ occurred_at: new Date(saved) }])
    })(),
  )

  it(
    "sans résultat, avec une relance passée ou illisible : 422 par champ, rien n'est écrit ; sans aucun champ : 400",
    inRollback(async () => {
      const { field, path, note } = await world()
      const due = { follow_up_due_on: ["n'est pas valide"] }
      expect(await note({ outcome: "", create_follow_up: "1", follow_up_due_on: dayOf(-1) })).toMatchObject(
        invalid({ outcome: ["n'est pas valide"], ...due }),
      )
      expect(await note({ create_follow_up: "1", follow_up_due_on: "pas une date" })).toMatchObject(invalid(due))
      expect(await note({ occurred_at: "2024-01-01T08:00" })).toMatchObject(invalid({ occurred_at: ["n'est pas valide"] }))
      for (const empty of [undefined, {}, { autre: "1" }]) expect((await field.post(path, empty)).status).toBe(400)
      expect(await noted()).toEqual([])
      expect(await followUps()).toEqual([])
    }),
  )

  it(
    "R2 : une relance refusée par le dépôt annule tout l'échange",
    inRollback(async () => {
      const { note } = await world()
      vi.spyOn(FollowUpRepository.prototype, "create").mockResolvedValue(failure("not_found"))
      expect((await note({ create_follow_up: "1" })).status).toBe(404)
      expect(await noted()).toEqual([])
      expect(await followUps()).toEqual([])
    }),
  )
})

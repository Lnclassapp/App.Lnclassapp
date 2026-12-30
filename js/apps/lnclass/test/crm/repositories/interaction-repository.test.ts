import { create, inRollback } from "@lnclass/db/testing"
import type { Interaction } from "@lnclass/domain/crm/entities/interaction"
import { expect, test } from "vitest"
import { InteractionRepository } from "#server/infrastructure/crm/repositories/interaction-repository.ts"
import { rows, testDatabase } from "./support.ts"

testDatabase()
const interactions = new InteractionRepository()

async function setup() {
  const school = await create("schools")
  const author = await create("users", { role: "team", team_role: "field" })
  const interaction: Interaction = {
    publicId: null,
    schoolId: school.id,
    authorId: author.id,
    kind: "call",
    occurredAt: new Date("2026-11-05T09:00:00Z"),
    contactId: null,
    contactName: "Mme Kouassi",
    outcome: "positive",
    nextStep: "Envoyer la plaquette",
    note: "Intéressée",
    source: "manual",
  }
  return { school, interaction }
}

test(
  "create écrit l'échange et le rend avec son public_id",
  inRollback(async () => {
    const { school, interaction } = await setup()
    const created = await interactions.create({ interaction })
    expect(created).toEqual({ ok: true, value: { ...interaction, publicId: expect.stringMatching(/^\w{14}$/) } })
    expect([created.ok && created.value]).toEqual(await interactions.recentForSchool({ schoolId: school.id, limit: 20, offset: 0 }))
  }),
)

test(
  "create rattache le contact choisi ; un contact inconnu ou d'une autre école est refusé, rien n'est écrit",
  inRollback(async () => {
    const { school, interaction } = await setup()
    const elsewhere = await create("crm_contacts")
    for (const contactPublicId of ["inconnu", elsewhere.public_id])
      expect(await interactions.create({ interaction, contactPublicId })).toMatchObject({ ok: false, code: "not_found" })
    expect(await rows("crm_interactions")).toEqual([])

    const contact = await create("crm_contacts", { school_id: school.id })
    const created = await interactions.create({ interaction, contactPublicId: contact.public_id })
    expect(created).toMatchObject({ ok: true, value: { contactId: contact.id } })
    expect(await rows("crm_interactions")).toMatchObject([{ contact_id: contact.id }])
  }),
)

test(
  "recentForSchool : du plus récent au plus ancien, la dernière écrite d'abord à instant égal, par pages, cette école seule",
  inRollback(async () => {
    const { school, interaction } = await setup()
    for (const [day, note] of [
      [1, "n0"],
      [2, "n1"],
      [2, "n2"],
    ])
      await interactions.create({
        interaction: { ...interaction, occurredAt: new Date(Date.UTC(2026, 10, Number(day))), note: String(note) },
      })
    await interactions.create({ interaction: { ...interaction, schoolId: (await create("schools")).id, note: "ailleurs" } })

    const notes = async (limit: number, offset: number) =>
      (await interactions.recentForSchool({ schoolId: school.id, limit, offset })).map(({ note }) => note)
    expect(await notes(20, 0)).toEqual(["n2", "n1", "n0"])
    expect(await notes(1, 1)).toEqual(["n1"])
    expect(await notes(20, 3)).toEqual([])
  }),
)

test("le journal est en ajout seul : ni modification, ni suppression (CA-12)", () => {
  expect(Object.getOwnPropertyNames(InteractionRepository.prototype).sort()).toEqual(["constructor", "create", "recentForSchool"])
})

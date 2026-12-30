import { create, inRollback } from "@lnclass/db/testing"
import { FollowUp, type FollowUpFields } from "@lnclass/domain/crm/entities/follow-up"
import { expect, test } from "vitest"
import { FollowUpRepository } from "#server/infrastructure/crm/repositories/follow-up-repository.ts"
import { race, rows, testDatabase } from "./support.ts"

testDatabase()
const followUps = new FollowUpRepository()
const AT = new Date("2026-11-05T09:00:00Z")

async function setup() {
  const school = await create("schools")
  const author = await create("users", { role: "team", team_role: "field" })
  const followUp = new FollowUp({
    publicId: null,
    schoolId: school.id,
    assigneeId: author.id,
    dueOn: "2026-11-06",
    reason: "Rappeler la direction",
    status: "open",
    doneAt: null,
    doneById: null,
    createdById: author.id,
    interactionId: null,
  })
  const add = async (changes: Partial<FollowUpFields> = {}) => {
    const result = await followUps.create({ followUp: followUp.with(changes) })
    if (!result.ok) throw new Error(result.code)
    return { created: result.value, publicId: result.value.publicId ?? "" }
  }
  return { school, author, followUp, add }
}

test(
  "create écrit une relance ouverte et la rend avec son public_id",
  inRollback(async () => {
    const { followUp, add } = await setup()
    const { created, publicId } = await add()
    expect(publicId).toHaveLength(14)
    expect(created).toEqual(followUp.with({ publicId }))
    expect(await followUps.findByPublicId({ publicId })).toEqual(created)
    expect(await followUps.findByPublicId({ publicId: "inconnu" })).toBeNull()
  }),
)

test(
  "create rattache l'échange de l'école désigné par son public_id, et refuse tout autre sans rien écrire",
  inRollback(async () => {
    const { school, followUp } = await setup()
    const elsewhere = await create("crm_interactions")
    for (const interactionPublicId of ["inconnu", elsewhere.public_id])
      expect(await followUps.create({ followUp, interactionPublicId })).toMatchObject({ ok: false, code: "not_found" })
    expect(await rows("crm_follow_ups")).toEqual([])

    const interaction = await create("crm_interactions", { school_id: school.id })
    const created = await followUps.create({ followUp, interactionPublicId: interaction.public_id })
    expect(created).toMatchObject({ ok: true, value: { interactionId: interaction.id } })
  }),
)

test(
  "complete la ferme avec qui et quand ; une seconde fois ne change rien ; inconnue : not_found",
  inRollback(async () => {
    const { author, add } = await setup()
    const { publicId } = await add()
    const done = { status: "done", doneAt: AT, doneById: author.id, isOpen: false }
    expect(await followUps.complete({ publicId, byId: author.id, at: AT })).toMatchObject({ ok: true, value: done })

    const other = await create("users", { role: "team" })
    const again = await followUps.complete({ publicId, byId: other.id, at: new Date(AT.getTime() + 3_600_000) })
    expect(again).toMatchObject({ ok: true, value: done })
    expect(await followUps.complete({ publicId: "inconnu", byId: author.id, at: AT })).toMatchObject({ ok: false, code: "not_found" })
  }),
)

test("deux « Faite » simultanés laissent le premier auteur et la première date", async () => {
  const { author, add } = await setup()
  const other = await create("users", { role: "team" })
  const { publicId } = await add()
  const [, second] = await race(
    () => followUps.complete({ publicId, byId: author.id, at: AT }),
    () => followUps.complete({ publicId, byId: other.id, at: new Date(AT.getTime() + 1000) }),
  )
  expect(second).toMatchObject({ ok: true, value: { doneById: author.id, doneAt: AT } })
})

test(
  "reassign change le responsable ; inconnue : not_found",
  inRollback(async () => {
    const { author, add } = await setup()
    const { publicId } = await add()
    const other = await create("users", { role: "team" })
    expect(await followUps.reassign({ publicId, assigneeId: other.id })).toMatchObject({ ok: true, value: { assigneeId: other.id } })
    expect((await followUps.findByPublicId({ publicId }))?.assigneeId).toBe(other.id)
    expect(await followUps.reassign({ publicId: "inconnu", assigneeId: author.id })).toMatchObject({ ok: false, code: "not_found" })
  }),
)

test(
  "la base exige un motif de 200 caractères au plus, une date de fin si elle est faite, aucune si elle est ouverte",
  inRollback(async () => {
    const { add } = await setup()
    await expect(add({ reason: "x".repeat(201) })).rejects.toThrow(/too long/)
    await expect(add({ status: "done" })).rejects.toThrow(/check constraint/)
    await expect(add({ doneAt: AT })).rejects.toThrow(/check constraint/)
  }),
)

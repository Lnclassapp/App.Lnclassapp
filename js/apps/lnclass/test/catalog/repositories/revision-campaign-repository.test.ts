import { db, sql } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { expect, test } from "vitest"
import { RevisionCampaignRepository } from "#server/infrastructure/catalog/repositories/revision-campaign-repository.ts"
import { at, contentAuthor, createCourse, createEssential, defined, testDatabase } from "./support.ts"

testDatabase()
const repository = new RevisionCampaignRepository()
const INVITE = "https://chat.whatsapp.com/AbCdEfGhIjKlMnOpQr1234"

const campaign = async (short_path: string, essential_id: number | null, status = "draft") =>
  create("revision_campaigns", {
    short_path,
    essential_id,
    status,
    published_at: status === "draft" ? null : at,
    author_id: (await contentAuthor()).id,
  })
const notion = async (given: Parameters<typeof createEssential>[1] = {}) =>
  createEssential(await createCourse({ name: "Les fractions" }), given)

test(
  "une campagne sans groupe se relit sans destination",
  inRollback(async () => {
    const { public_id } = await campaign("r1", (await notion()).id)
    const found = defined(await repository.find({ publicId: public_id }))

    expect([found.destinationId, found.destinationUrl, found.available]).toEqual([null, null, true])
  }),
)

test(
  "une campagne dont la leçon n'est plus publiée devient indisponible",
  inRollback(async () => {
    const { id, course_id } = await notion()
    const { public_id } = await campaign("r1", id, "active")
    expect((await repository.find({ publicId: public_id }))?.available).toBe(true)

    await db().updateTable("courses").set({ status: "archived", archived_at: at }).where("id", "=", course_id).execute()
    expect((await repository.find({ publicId: public_id }))?.available).toBe(false)
  }),
)

test(
  "publier après la préparation d'un changement d'adresse protège l'adresse publiée",
  inRollback(async () => {
    const draft = defined(await repository.find({ publicId: (await campaign("r1", (await notion()).id)).public_id }))
    expect(draft.isPathEditable).toBe(true)

    await repository.changeStatus({ id: draft.id, status: "active", publishedAt: at })
    expect(await repository.updateShortPath({ id: draft.id, shortPath: "revision-fractions" })).toEqual({
      ok: false,
      code: "conflict",
      errors: { short_path: ["published"] },
    })
    expect((await repository.findByShortPath({ shortPath: "r1" }))?.id).toBe(draft.id)
  }),
)

test(
  "l'adresse prise est un conflit ; une campagne créée sert son groupe, puis le dernier ajouté",
  inRollback(async () => {
    const input = { essentialId: (await notion()).id, invite: INVITE, authorId: (await contentAuthor()).id, at }
    const created = await repository.create({ ...input, shortPath: "r1" })
    if (!created.ok) throw new Error(created.code)
    expect(created.value).toMatchObject({ shortPath: "r1", status: "draft", destinationUrl: INVITE, courseName: "Les fractions" })

    expect(await repository.create({ ...input, shortPath: "r1" })).toEqual({
      ok: false,
      code: "conflict",
      errors: { short_path: ["taken"] },
    })
    const next = await repository.addDestination({ ...input, id: created.value.id, invite: `${INVITE}5` })
    expect(next.destinationUrl).toBe(`${INVITE}5`)
    expect(await repository.autoShortPaths()).toEqual(["r1"])
  }),
)

// Un index posé le temps du test (annulé avec sa transaction) : seule l'unicité de l'adresse courte devient un conflit.
test(
  "toute autre unicité violée remonte, et n'écrit pas la campagne",
  inRollback(async () => {
    await sql`CREATE UNIQUE INDEX test_unique_destination_url ON revision_campaign_destinations (url)`.execute(db())
    const input = { essentialId: (await notion()).id, invite: INVITE, authorId: (await contentAuthor()).id, at }
    await repository.create({ ...input, shortPath: "r1" })

    await expect(repository.create({ ...input, shortPath: "r2" })).rejects.toMatchObject({ constraint: "test_unique_destination_url" })
    expect(await repository.findByShortPath({ shortPath: "r2" })).toBeNull()
  }),
)

test(
  "une campagne sans notion ni destination se lit indisponible, sans groupe",
  inRollback(async () => {
    const { public_id } = await campaign("r1", null)
    const read = defined(await repository.find({ publicId: public_id }))

    expect([read.available, read.notionName, read.courseName, read.destinationId, read.destinationUrl]).toEqual([
      false,
      null,
      null,
      null,
      null,
    ])
  }),
)

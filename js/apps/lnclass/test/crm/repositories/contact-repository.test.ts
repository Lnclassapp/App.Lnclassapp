import { create, inRollback } from "@lnclass/db/testing"
import { Contact, type ContactFields } from "@lnclass/domain/crm/entities/contact"
import { expect, test } from "vitest"
import { ContactRepository } from "#server/infrastructure/crm/repositories/contact-repository.ts"
import { rows, testDatabase } from "./support.ts"

testDatabase()
const contacts = new ContactRepository()
const FIRST = new Date("2026-11-06T09:00:00Z")

async function setup() {
  const school = await create("schools")
  const author = await create("users", { role: "team", team_role: "field" })
  const add = async (changes: Partial<ContactFields> = {}) => {
    const result = await contacts.create({
      contact: new Contact({
        publicId: null,
        schoolId: school.id,
        fullName: "Mme Kouassi",
        position: "director",
        phone: "0701020304",
        note: null,
        createdById: author.id,
        archivedAt: null,
        ...changes,
      }),
    })
    if (!result.ok) throw new Error(result.code)
    return { contact: result.value, publicId: result.value.publicId ?? "" }
  }
  return { school, add }
}

test(
  "create écrit le contact et le rend avec son public_id",
  inRollback(async () => {
    const { contact, publicId } = await (await setup()).add()
    expect(publicId).toHaveLength(14)
    expect(await contacts.findByPublicId({ publicId })).toEqual(contact)
    expect(await contacts.findByPublicId({ publicId: "inconnu" })).toBeNull()
  }),
)

test(
  "un numéro mal formé est refusé et rien n'est écrit ; sans numéro, le contact passe",
  inRollback(async () => {
    const { add } = await setup()
    for (const phone of ["12345", "0701020304\n", "0201020304"]) {
      const contact = new Contact({ ...(await add({ phone: null })).contact, phone })
      expect(await contacts.create({ contact })).toEqual({ ok: false, code: "invalid", errors: { phone: ["invalid"] } })
    }
    expect(await rows("crm_contacts")).toHaveLength(3)
  }),
)

test(
  "activeForSchool : les contacts non archivés de l'école, par nom sans casse",
  inRollback(async () => {
    const { school, add } = await setup()
    await add({ fullName: "zoé" })
    await add({ fullName: "Aya" })
    const { publicId } = await add({ fullName: "Bamba" })
    await add({ fullName: "Autre école", schoolId: (await create("schools")).id })
    await add({ fullName: "Yao" })
    await contacts.archive({ publicId, at: FIRST })
    expect((await contacts.activeForSchool({ schoolId: school.id })).map(({ fullName }) => fullName)).toEqual(["Aya", "Yao", "zoé"])
  }),
)

test(
  "archiver date une seule fois ; un contact inconnu est not_found",
  inRollback(async () => {
    const { publicId } = await (await setup()).add()
    expect(await contacts.archive({ publicId, at: FIRST })).toMatchObject({ ok: true, value: { archivedAt: FIRST } })
    const again = await contacts.archive({ publicId, at: new Date(FIRST.getTime() + 86_400_000) })
    expect(again).toMatchObject({ ok: true, value: { archivedAt: FIRST } })
    expect((await contacts.findByPublicId({ publicId }))?.archivedAt).toEqual(FIRST)
    expect(await contacts.archive({ publicId: "inconnu", at: FIRST })).toMatchObject({ ok: false, code: "not_found" })
  }),
)

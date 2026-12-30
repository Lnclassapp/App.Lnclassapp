import { describe, expect, it } from "vitest"
import { Contact } from "../../../src/crm/entities/contact.ts"
import { ManageCrmPolicy } from "../../../src/crm/policies/manage-crm-policy.ts"
import type { ContactRepositoryPort } from "../../../src/crm/ports/contact-repository-port.ts"
import { AddContact } from "../../../src/crm/use-cases/add-contact.ts"
import { ArchiveContact } from "../../../src/crm/use-cases/archive-contact.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { failure, success } from "../../../src/shared/result.ts"
import { granted, refusal, stub } from "../../billing/fakes.ts"
import { CONTENT, FIELD } from "../fakes.ts"

const NOW = new Date("2026-11-06T09:00:00Z")
const policy = new ManageCrmPolicy()

describe("AddContact", () => {
  const add = async (values: Partial<Parameters<AddContact["call"]>[0]> = {}) => {
    const created: Contact[] = []
    const contacts = stub<ContactRepositoryPort>({
      create: async ({ contact }) => {
        created.push(contact)
        return success(contact)
      },
    })
    const input = { actor: FIELD, schoolId: 31, fullName: "Mme Kouassi", position: "director", phone: "0701020304", note: null, ...values }
    return { result: await new AddContact({ contacts, policy }).call(input), created }
  }

  it("CA-09 : ajoute un contact, nom nettoyé, numéro normalisé, auteur gardé", async () => {
    const { created } = await add({ fullName: "  Mme   Kouassi ", phone: "07 01 02 03 04", note: " Joignable le matin " })
    expect(created).toEqual([
      new Contact({
        publicId: null,
        schoolId: 31,
        fullName: "Mme Kouassi",
        position: "director",
        phone: "0701020304",
        note: "Joignable le matin",
        createdById: 7,
        archivedAt: null,
      }),
    ])
    expect(created[0]?.isArchived).toBe(false)
  })

  it.each([" ", "", null])("le numéro est facultatif : %j", async (phone) => {
    expect(granted((await add({ phone })).result).phone).toBeNull()
  })

  it.each<[string, Parameters<typeof add>[0], string, object]>([
    ["CA-10 : 12345", { phone: "12345" }, "invalid", { phone: ["invalid"] }],
    ["un nom vide", { fullName: " " }, "invalid", { full_name: ["blank"] }],
    ["un nom de 81 caractères", { fullName: "a".repeat(81) }, "invalid", { full_name: ["too_long"] }],
    ["une fonction inconnue", { position: "king" }, "invalid", { position: ["inclusion"] }],
    ["une note de 501 caractères", { note: "a".repeat(501) }, "invalid", { note: ["too_long"] }],
    [
      "tout faux à la fois",
      { fullName: null, position: null, phone: "x", note: "a".repeat(501) },
      "invalid",
      { full_name: ["blank"], position: ["inclusion"], phone: ["invalid"], note: ["too_long"] },
    ],
    ["un membre content", { actor: CONTENT }, "forbidden", {}],
  ])("%s est refusé, rien n'est écrit", async (_title, values, code, errors) => {
    const { result, created } = await add(values)
    expect([refusal(result), created]).toEqual([[code, errors], []])
  })
})

describe("ArchiveContact", () => {
  const archive = async (actor = FIELD) => {
    const archived: object[] = []
    const contacts = stub<ContactRepositoryPort>({
      archive: async (input) => {
        archived.push(input)
        return failure("not_found")
      },
    })
    const result = await new ArchiveContact({ contacts, policy, clock: fixedClock(NOW) }).call({ actor, publicId: "ctc_abc" })
    return { code: refusal(result)[0], archived }
  }

  it("CA-09 : archive à l'heure de l'horloge, et rend la réponse du dépôt telle quelle", async () => {
    expect(await archive()).toEqual({ code: "not_found", archived: [{ publicId: "ctc_abc", at: NOW }] })
  })

  it("un membre content est refusé et rien n'est archivé", async () => {
    expect(await archive(CONTENT)).toEqual({ code: "forbidden", archived: [] })
  })
})

import { beforeEach, expect, test } from "vitest"
import { IllustrationInput } from "../../../src/communication/dtos/illustration-input.ts"
import { Illustration } from "../../../src/communication/entities/illustration.ts"
import { ManageIllustrationsPolicy } from "../../../src/communication/policies/manage-illustrations-policy.ts"
import type { IllustrationRepositoryPort } from "../../../src/communication/ports/illustration-repository-port.ts"
import { RenameIllustration } from "../../../src/communication/use-cases/rename-illustration.ts"
import { actor, codeOf, FakeTransaction, illustration, OUTSIDERS, partial, refusal, unwrap, utc } from "../fakes.ts"

const RETIRED_AT = utc(2026, 10, 5, 9)
const LIBRARY = [
  illustration({ id: 1, publicId: "ill00000000001", name: "Bus scolaire" }),
  illustration({ id: 2, publicId: "ill00000000002", name: "Cantine", retiredAt: RETIRED_AT }),
]
let renames: unknown[]
let transaction: FakeTransaction
beforeEach(() => {
  renames = []
  transaction = new FakeTransaction()
})

const illustrations = partial<IllustrationRepositoryPort>({
  findByPublicId: async ({ publicId }) => LIBRARY.find((it) => it.publicId === publicId) ?? null,
  rename: async ({ id, name }) => {
    renames.push([id, name])
    const found = LIBRARY.find((it) => it.id === id)
    return found ? new Illustration({ ...found, name }) : null
  },
})
const rename = (publicId: string, name: string | null, by = actor("team", 9, { teamRole: "field" }) as ReturnType<typeof actor> | null) =>
  new RenameIllustration({ illustrations, transaction, policy: new ManageIllustrationsPolicy() }).call({
    actor: by,
    publicId,
    dto: new IllustrationInput({ name }),
  })

test("l'équipe renomme « Bus scolaire » : seul le nom change, dans une transaction, et l'illustration est relue", async () => {
  const renamed = unwrap(await rename("ill00000000001", "  Car   scolaire "))

  expect(renames).toEqual([[1, "Car scolaire"]])
  expect(renamed).toMatchObject({ publicId: "ill00000000001", name: "Car scolaire", viewBox: "0 0 64 64" })
  expect(transaction.calls).toBe(1)
})

test("le renommage n'exige pas de fichier ; une illustration retirée garde son nom modifiable", async () => {
  expect(unwrap(await rename("ill00000000002", "Cantine scolaire"))).toMatchObject({ name: "Cantine scolaire", retiredAt: RETIRED_AT })
})

test("AV-11 : hors de l'équipe : forbidden, rien n'est renommé", async () => {
  for (const by of OUTSIDERS) expect(codeOf(await rename("ill00000000001", "Car", by)), by?.role).toBe("forbidden")
  expect(renames).toEqual([])
  expect(transaction.calls).toBe(0)
})

test.each(["info", "inconnue", ""])(
  "AV-10 : l'illustration de base ou inconnue « %s » n'existe pas pour le renommage",
  async (publicId) => {
    expect(codeOf(await rename(publicId, "Car"))).toBe("not_found")
    expect(renames).toEqual([])
  },
)

test.each([
  [" ", "blank"],
  ["C".repeat(31), { code: "too_long", count: 30 }],
  [null, "blank"],
])("le nom %j est refusé sous « Nom » ; rien n'est renommé", async (name, error) => {
  expect(refusal(await rename("ill00000000001", name))).toEqual({ code: "invalid", errors: { name: [error] } })
  expect(renames).toEqual([])
  expect(transaction.calls).toBe(0)
})

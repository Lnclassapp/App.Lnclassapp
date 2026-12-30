import { beforeEach, expect, test } from "vitest"
import { Illustration } from "../../../src/communication/entities/illustration.ts"
import { ManageIllustrationsPolicy } from "../../../src/communication/policies/manage-illustrations-policy.ts"
import type { IllustrationRepositoryPort } from "../../../src/communication/ports/illustration-repository-port.ts"
import { RetireIllustration } from "../../../src/communication/use-cases/retire-illustration.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { actor, codeOf, FakeTransaction, illustration, OUTSIDERS, partial, unwrap, utc } from "../fakes.ts"

const NOW = utc(2026, 10, 6, 10)
const FIRST = utc(2026, 10, 5, 9)
const LIBRARY = [
  illustration({ id: 1, publicId: "ill00000000001", name: "Bus scolaire" }),
  illustration({ id: 2, publicId: "ill00000000002", name: "Cantine", retiredAt: FIRST }),
]
let retirements: unknown[]
let transaction: FakeTransaction
beforeEach(() => {
  retirements = []
  transaction = new FakeTransaction()
})

/** Comme l'adaptateur : seule une illustration encore offerte prend la date. */
const illustrations = partial<IllustrationRepositoryPort>({
  findByPublicId: async ({ publicId }) => LIBRARY.find((it) => it.publicId === publicId) ?? null,
  retire: async ({ id, at }) => {
    retirements.push([id, at])
    const found = LIBRARY.find((it) => it.id === id)
    return found ? new Illustration({ ...found, retiredAt: found.retiredAt ?? at }) : null
  },
})
const retire = (publicId: string, by = actor("team", 9, { teamRole: "admin" }) as ReturnType<typeof actor> | null) =>
  new RetireIllustration({ illustrations, transaction, policy: new ManageIllustrationsPolicy(), clock: fixedClock(NOW) }).call({
    actor: by,
    publicId,
  })

test("AV-10 : l'équipe retire « Bus scolaire » : retirée maintenant, dans une transaction, et relue", async () => {
  const retired = unwrap(await retire("ill00000000001"))

  expect(retirements).toEqual([[1, NOW]])
  expect(retired).toMatchObject({ publicId: "ill00000000001", retiredAt: NOW, isRetired: true })
  expect(transaction.calls).toBe(1)
})

test("AV-10 : retirer de nouveau une illustration retirée garde sa première date", async () => {
  expect(unwrap(await retire("ill00000000002"))?.retiredAt).toEqual(FIRST)
})

test("AV-11 : hors de l'équipe : forbidden, rien n'est retiré", async () => {
  for (const by of OUTSIDERS) expect(codeOf(await retire("ill00000000001", by)), by?.role).toBe("forbidden")
  expect(retirements).toEqual([])
  expect(transaction.calls).toBe(0)
})

test.each(["info", "holidays", "inconnue"])("AV-10 : l'illustration de base ou inconnue « %s » ne se retire pas", async (publicId) => {
  expect(codeOf(await retire(publicId))).toBe("not_found")
  expect(retirements).toEqual([])
})

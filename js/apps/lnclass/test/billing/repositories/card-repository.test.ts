import { db, isUniqueViolation } from "@lnclass/db"
import { create, inRollback, useTestDatabase } from "@lnclass/db/testing"
import { ActivationCode } from "@lnclass/domain/billing/entities/activation-code"
import { activeRecordEncryption } from "@lnclass/rails-compat"
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest"
import { CardRepository } from "#server/infrastructure/billing/repositories/card-repository.ts"

let drop: () => Promise<void>
beforeAll(async () => {
  drop = (await useTestDatabase()).drop
})
afterAll(() => drop())
afterEach(() => {
  vi.restoreAllMocks()
})

const AT = new Date("2026-11-12T10:00:00Z")
const UNTIL = "2027-07-31"
const { deterministic: codes } = activeRecordEncryption({
  primaryKey: "cle-primaire-fictive-de-test-0000",
  deterministicKey: "cle-deterministe-fictive-test-000",
  keyDerivationSalt: "sel-fictif-de-test-00000000000000",
})
const repository = new CardRepository({ codes })

const setup = async () => ({ team: await create("users", { role: "team" }), point: await create("billing_relay_points") })
type Context = Awaited<ReturnType<typeof setup>>
const inContext = (body: (context: Context) => Promise<void>) => inRollback(async () => body(await setup()))
const batch = ({ team, point }: Context, { quantity = 1, price = 10_000, validUntil = UNTIL } = {}) =>
  repository.createBatch({ relayPointId: point.id, quantity, unitPriceXof: price, validUntil, createdById: team.id, at: AT })
const pick = <T>(items: readonly T[], index = 0): T => {
  const item = items[index]
  if (item === undefined) throw new Error("élément absent")
  return item
}
const oneCard = async (context: Context) => pick((await batch(context)).cards)
const student = async () => (await create("users")).id
const activate = (cardId: number | null, studentId: number, schoolId: number | null = null) =>
  repository.activate({ cardId: Number(cardId), studentId, schoolId, at: AT })
const cancel = (context: Context, cardId: number | null, reason = "perdue") =>
  repository.cancel({ cardId: Number(cardId), byId: context.team.id, reason, at: AT })

test(
  "crée un lot avec ses cartes remises, numéros et codes uniques",
  inContext(async (context) => {
    const created = await batch(context, { quantity: 5 })
    expect(created).toMatchObject({
      quantity: 5,
      unitPriceXof: 10_000,
      validUntil: UNTIL,
      relayPointId: context.point.id,
      createdById: context.team.id,
      createdAt: AT,
    })
    expect(created.publicId).toHaveLength(14)
    expect(new Set(created.cards.map((card) => card.serial)).size).toBe(5)
    expect(new Set(created.cards.map((card) => card.code)).size).toBe(5)
    for (const card of created.cards) {
      expect(card).toMatchObject({
        state: "issued",
        priceXof: 10_000,
        validUntil: UNTIL,
        batchId: created.id,
        relayPointId: context.point.id,
      })
      expect(ActivationCode.isWellFormed(card.code ?? "")).toBe(true)
    }
  }),
)

test(
  "le code est chiffré en base",
  inContext(async (context) => {
    const card = await oneCard(context)
    const { code } = await db().selectFrom("billing_activation_cards").select("code").executeTakeFirstOrThrow()
    expect(code).not.toContain(card.code)
    expect(codes.decrypt(code)).toBe(card.code)
  }),
)

test(
  "ne réessaie que sur la collision de l'index du code, au plus 5 fois, puis lève",
  inContext(async (context) => {
    const { code } = await oneCard(context)
    const generate = vi.spyOn(ActivationCode, "generate").mockReturnValue(code ?? "")
    await expect(batch(context)).rejects.toSatisfy(isUniqueViolation)
    expect(generate).toHaveBeenCalledTimes(5)
  }),
)

test(
  "retire un code quand il entre en collision",
  inContext(async (context) => {
    const { code } = await oneCard(context)
    vi.spyOn(ActivationCode, "generate")
      .mockReturnValueOnce(code ?? "")
      .mockReturnValueOnce("ABCDEFGHJKMN")
    expect((await batch(context)).cards.map((card) => card.code)).toEqual(["ABCDEFGHJKMN"])
  }),
)

test(
  "liste les cartes d'un lot par numéro, rien pour un lot inconnu",
  inContext(async (context) => {
    const created = await batch(context, { quantity: 3 })
    await oneCard(context)
    const listed = await repository.cardsOfBatch({ batchPublicId: created.publicId ?? "" })
    expect(listed).toEqual([...created.cards].sort((a, b) => Number(a.serial) - Number(b.serial)))
    expect(await repository.cardsOfBatch({ batchPublicId: "inconnu" })).toEqual([])
  }),
)

test(
  "retrouve une carte par son code ou son numéro, null sinon",
  inContext(async (context) => {
    const card = await oneCard(context)
    expect(await repository.lockByCode({ code: card.code ?? "" })).toEqual(card)
    expect(await repository.lockByCode({ code: "AAAAAAAAAAAA" })).toBeNull()
    expect(await repository.findBySerial({ serial: Number(card.serial) })).toEqual(card)
    expect(await repository.findBySerial({ serial: 0 })).toBeNull()
  }),
)

const rewrite = (id: number | null, values: { code?: string; state?: string }) =>
  db().updateTable("billing_activation_cards").set(values).where("id", "=", Number(id)).execute()

test(
  "la base refuse un code en double",
  inContext(async (context) => {
    const { cards } = await batch(context, { quantity: 2 })
    await expect(rewrite(pick(cards, 1).id, { code: codes.encrypt(pick(cards).code ?? "") })).rejects.toSatisfy(isUniqueViolation)
  }),
)

test(
  "la base refuse un état inconnu",
  inContext(async (context) => {
    await expect(rewrite((await oneCard(context)).id, { state: "stolen" })).rejects.toMatchObject({ code: "23514" })
  }),
)

test(
  "un code illisible lève plutôt que de passer pour un code",
  inContext(async (context) => {
    const card = await oneCard(context)
    await rewrite(card.id, { code: "ABCDEFGHJKMN" })
    await expect(repository.findBySerial({ serial: Number(card.serial) })).rejects.toThrow("illisible")
  }),
)

test(
  "active une carte pour un élève et son école, ou sans école",
  inContext(async (context) => {
    const { cards } = await batch(context, { quantity: 2 })
    const [first, second] = [await student(), await student()]
    const school = await create("schools")
    expect(await activate(pick(cards).id, first, school.id)).toMatchObject({
      ok: true,
      value: { state: "activated", studentId: first, schoolId: school.id, activatedAt: AT },
    })
    expect(await repository.subscribedUntil({ studentId: first })).toBe(UNTIL)
    expect(await activate(pick(cards, 1).id, second)).toMatchObject({ ok: true, value: { schoolId: null } })
  }),
)

test(
  "refuse une carte déjà utilisée ou annulée",
  inContext(async (context) => {
    const { cards } = await batch(context, { quantity: 2 })
    await activate(pick(cards).id, await student())
    await cancel(context, pick(cards, 1).id)
    expect(await activate(pick(cards).id, await student())).toEqual({ ok: false, code: "conflict", errors: { base: ["card_used"] } })
    expect(await activate(pick(cards, 1).id, await student())).toEqual({ ok: false, code: "invalid", errors: { base: ["card_cancelled"] } })
  }),
)

test(
  "refuse une 2e carte activée pour le même élève et la même année, la carte reste remise",
  inContext(async (context) => {
    const { cards } = await batch(context, { quantity: 2 })
    const studentId = await student()
    await activate(pick(cards).id, studentId)
    expect(await activate(pick(cards, 1).id, studentId)).toEqual({
      ok: false,
      code: "conflict",
      errors: { base: ["already_subscribed"], subscribed_until: [UNTIL] },
    })
    expect(await repository.findBySerial({ serial: Number(pick(cards, 1).serial) })).toMatchObject({ state: "issued", studentId: null })
  }),
)

test(
  "l'index unique partiel ne vise que les cartes activées : une carte annulée n'empêche pas d'activer",
  inContext(async (context) => {
    const { cards } = await batch(context, { quantity: 2 })
    const studentId = await student()
    await activate(pick(cards).id, studentId)
    await rewrite(pick(cards).id, { state: "cancelled" })
    expect(await activate(pick(cards, 1).id, studentId)).toMatchObject({ ok: true, value: { state: "activated" } })
  }),
)

test(
  "subscribedUntil rend la fin d'abonnement la plus tardive, null sans carte activée",
  inContext(async (context) => {
    const studentId = await student()
    expect(await repository.subscribedUntil({ studentId })).toBeNull()
    for (const validUntil of ["2028-07-31", UNTIL]) await activate(pick((await batch(context, { validUntil })).cards).id, studentId)
    expect(await repository.subscribedUntil({ studentId })).toBe("2028-07-31")
  }),
)

test(
  "annule une carte remise avec l'auteur, la date et le motif",
  inContext(async (context) => {
    expect(await cancel(context, (await oneCard(context)).id)).toMatchObject({
      ok: true,
      value: { state: "cancelled", cancelledById: context.team.id, cancelReason: "perdue", cancelledAt: AT },
    })
  }),
)

test(
  "refuse d'annuler une carte activée ou déjà annulée",
  inContext(async (context) => {
    const { cards } = await batch(context, { quantity: 2 })
    await activate(pick(cards).id, await student())
    await cancel(context, pick(cards, 1).id)
    expect(await cancel(context, pick(cards).id, "x")).toEqual({ ok: false, code: "conflict", errors: { base: ["card_activated"] } })
    expect(await cancel(context, pick(cards, 1).id, "x")).toEqual({ ok: false, code: "conflict", errors: { base: ["card_cancelled"] } })
  }),
)

import { describe, expect, it } from "vitest"
import { ActivationCard, type ActivationCardFields } from "../../../src/billing/entities/activation-card.ts"
import { Offer } from "../../../src/billing/entities/offer.ts"
import { ActivateCardPolicy } from "../../../src/billing/policies/activate-card-policy.ts"
import type { CardRepositoryPort } from "../../../src/billing/ports/card-repository-port.ts"
import { ActivateCard } from "../../../src/billing/use-cases/activate-card.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import type { CalendarDate } from "../../../src/shared/calendar-date.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { success } from "../../../src/shared/result.ts"
import { FakeAuditLog, FakeEventLog, FakeTransaction, granted, refusal, STUDENT, stub, TEACHER } from "../fakes.ts"

const NOW = new Date("2026-11-16T10:00:00Z")
const CODE = "K7QHM3XP9TRA"
const UNTIL = Offer.VALID_UNTIL

type Options = {
  card?: ActivationCardFields | null
  subscribedUntil?: CalendarDate | null
  schoolId?: number | null
  actor?: Actor | null
  eventLog?: FakeEventLog
}

const activate = async (rawCode: string | null, options: Options = {}) => {
  const { subscribedUntil = null, schoolId = 12, actor = STUDENT, eventLog = new FakeEventLog() } = options
  const card =
    options.card === null
      ? null
      : new ActivationCard({
          id: 40,
          publicId: "card-pub-1",
          serial: 21,
          code: CODE,
          relayPointId: 3,
          validUntil: UNTIL,
          priceXof: 10_000,
          ...options.card,
        })
  const activated: Parameters<CardRepositoryPort["activate"]>[0][] = []
  const cards = stub<CardRepositoryPort>({
    lockByCode: async ({ code }) => (card?.code === code ? card : null),
    subscribedUntil: async () => subscribedUntil,
    activate: async (input) => {
      activated.push(input)
      return success(new ActivationCard({ ...card, state: "activated", studentId: input.studentId, activatedAt: input.at }))
    },
  })
  const auditLog = new FakeAuditLog()
  const transaction = new FakeTransaction()
  const schools = { schoolIdOfStudent: async () => schoolId }
  const useCase = new ActivateCard({
    cards,
    schools,
    auditLog,
    eventLog,
    transaction,
    policy: new ActivateCardPolicy(),
    clock: fixedClock(NOW),
  })
  return { result: await useCase.call({ actor, rawCode }), activated, audit: auditLog.events, events: eventLog.events, transaction }
}

describe("ActivateCard", () => {
  it("un code en minuscules avec des espaces et des tirets active la carte pour l'école de l'élève", async () => {
    const { result, activated, audit, transaction } = await activate(" k7qh-m3xp 9tra ")
    expect(granted(result).state).toBe("activated")
    expect(activated).toEqual([{ cardId: 40, studentId: 9, schoolId: 12, at: NOW }])
    expect(audit).toEqual([
      {
        action: "billing.card_activated",
        actorId: 9,
        at: NOW,
        subjectType: "ActivationCard",
        subjectId: 40,
        metadata: { serial: 21, relay_point_id: 3, school_id: 12 },
      },
    ])
    expect(transaction.calls).toBe(1)
  })

  it("un élève sans école active quand même ; la carte n'est rattachée à aucune école", async () => {
    const { result, activated } = await activate(CODE, { schoolId: null })
    expect([result.ok, activated[0]?.schoolId]).toEqual([true, null])
  })

  it.each<[string | null, Options]>([
    ["ZZZZZZZZZZZZ", {}],
    ["abc", {}],
    ["", {}],
    [null, {}],
    [CODE, { card: null }],
  ])("un code inconnu ou mal formé est refusé sans rien changer : %j", async (raw, options) => {
    const { result, activated, audit } = await activate(raw, options)
    expect(refusal(result)).toEqual(["invalid", { code: ["unknown"] }])
    expect([activated, audit]).toEqual([[], []])
  })

  it.each<[string, Options, string, Record<string, string[]>]>([
    ["une carte déjà activée", { card: { state: "activated" } }, "conflict", { base: ["card_used"] }],
    ["une carte annulée", { card: { state: "cancelled" } }, "invalid", { base: ["card_cancelled"] }],
    [
      "un élève déjà abonné pour l'année",
      { subscribedUntil: UNTIL },
      "conflict",
      { base: ["already_subscribed"], subscribed_until: [UNTIL] },
    ],
    ["un enseignant", { actor: TEACHER }, "forbidden", {}],
    ["un visiteur", { actor: null }, "forbidden", {}],
  ])("%s est refusé, rien n'est écrit", async (_title, options, code, errors) => {
    const { result, activated, audit, events } = await activate(CODE, options)
    expect(refusal(result)).toEqual([code, errors])
    expect([activated, audit, events]).toEqual([[], [], []])
  })

  it("un abonnement antérieur plus court que la carte n'empêche pas l'activation", async () => {
    const { result, activated } = await activate(CODE, { subscribedUntil: "2026-07-31" })
    expect([result.ok, activated[0]?.cardId]).toEqual([true, 40])
  })

  // Le montant vient de la carte, pas du tarif courant ; une carte offerte journalise 0.
  it.each([10_000, 7_500, 0])("activer une carte de %d F écrit card_activated avec le montant figé de la carte", async (priceXof) => {
    const { events } = await activate(CODE, { card: { priceXof } })
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({
      name: "card_activated",
      userId: 9,
      role: "student",
      schoolId: 12,
      occurredAt: NOW,
      dedupKey: "card:card-pub-1:on",
      properties: { price_xof: priceXof },
    })
  })

  it("un échec du journal ne fait pas échouer l'activation", async () => {
    const eventLog = new FakeEventLog()
    eventLog.failNext = true
    const { result, events } = await activate(CODE, { eventLog })
    expect([result.ok, events]).toEqual([true, []])
  })
})

import { create, inRollback } from "@lnclass/db/testing"
import type { ActivationCard } from "@lnclass/domain/billing/entities/activation-card"
import { ActivateCard } from "@lnclass/domain/billing/use-cases/activate-card"
import { failure } from "@lnclass/domain/shared/result"
import { afterEach, expect, test, vi } from "vitest"
import type { RefusedActivation } from "#contracts/billing/activations.ts"
import activations from "#server/api/billing/activations.routes.ts"
import { cardRepository } from "#server/api/billing/cards.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { redirectSubscriptionRequired } from "#server/http/visit-session.ts"
import { CardRepository } from "#server/infrastructure/billing/repositories/card-repository.ts"
import { type Client, events, expectRights, signInAs, testApp, visitor, withDatabase } from "../../../support/index.ts"
import { audits, boutiqueAwa, cardOf, cards, closeBeta, enrolled, travelTo } from "./support.ts"

withDatabase()
// Un exercice bloqué range son adresse dans la session : cette route de test le fait à sa place.
const blockedAt = (router: Router): void => {
  router.post("/api/test/blocked", roles("student"), async (c) => redirectSubscriptionRequired(c, await c.req.json()))
}
testApp([activations, blockedAt])
closeBeta()
afterEach(() => void vi.restoreAllMocks())

const PATH = "/api/abonnement/activation"
const UNKNOWN = "Ce code n'existe pas. Vérifie-le sur ta carte."
const ALREADY = "Tu es déjà abonné jusqu'au 31 juillet 2027. Garde cette carte pour un camarade."

/** Tel qu'un élève le tape : en minuscules, avec des espaces. */
const typed = (card: ActivationCard | undefined) => ` ${(card?.code ?? "").toLowerCase().match(/.{4}/g)?.join(" ")} `
const activate = (client: Client, code: unknown) => client.post<RefusedActivation>(PATH, { code })
const refusal = (message: string, status = 422) => ({ status, json: { errors: { code: [message] } } })

/** Le 20 novembre, l'élève inscrit au lancement est bloqué ; 15 cartes restent à vendre. */
async function setup() {
  travelTo("2026-11-09T08:00:00Z")
  const { issued } = await boutiqueAwa()
  const student = await signInAs("student", { created_at: new Date() })
  const school = await enrolled(student.user.id)
  travelTo("2026-11-20T08:00:00Z")
  const [card, second] = issued
  if (!card || !second) throw new Error("cartes absentes")
  return { student, school, card, second }
}
const check = (title: string, body: (given: Awaited<ReturnType<typeof setup>>) => Promise<void>) =>
  test(
    title,
    inRollback(async () => body(await setup())),
  )

check("un code en minuscules avec des espaces abonne l'élève jusqu'au 31 juillet 2027", async ({ student, school, card }) => {
  const reply = await activate(student, typed(card))
  expect(reply).toMatchObject({
    status: 200,
    json: { redirect: "/abonnement", flash: { kind: "notice", message: "Ton abonnement est actif jusqu'au 31 juillet 2027" } },
  })
  expect(await cardOf(card.id)).toMatchObject({
    state: "activated",
    student_id: student.user.id,
    school_id: school.id,
    activated_at: new Date(),
  })
  expect(await cardRepository().subscribedUntil({ studentId: student.user.id })).toBe("2027-07-31")
  expect((await audits("billing.card_activated")).at(-1)).toMatchObject({ actor_id: student.user.id, subject_id: card.id })
  expect(await events("card_activated")).toMatchObject([
    { user_id: student.user.id, school_id: school.id, properties: { price_xof: 10_000 } },
  ])
})

for (const [returnTo, target] of [
  ["/students/exercises/1", "/students/exercises/1"],
  ["//evil.example", "/abonnement"],
  ["/\\evil.example", "/abonnement"],
  ["https://evil.example", "/abonnement"],
  ["", "/abonnement"],
  [12, "/abonnement"],
] as const)
  check(`bloqué à « ${returnTo} », l'élève arrive à ${target} après l'activation`, async ({ student, card }) => {
    await student.post("/api/test/blocked", { returnTo })
    expect((await activate(student, typed(card))).json).toMatchObject({ redirect: target })
  })

check("l'adresse de retour ne sert qu'une fois", async ({ student, card }) => {
  await student.post("/api/test/blocked", { returnTo: "/students/exercises/1" })
  await activate(student, "zzzz zzzz zzzz")
  expect((await activate(student, typed(card))).json).toMatchObject({ redirect: "/students/exercises/1" })
})

check("un élève sans école active quand même ; la carte n'est rattachée à aucune école", async ({ card }) => {
  const loner = await signInAs("student")
  expect((await activate(loner, typed(card))).status).toBe(200)
  expect(await cardOf(card.id)).toMatchObject({ school_id: null, student_id: loner.user.id })
})

check("un autre élève saisissant le même code lit « Cette carte a déjà été utilisée. »", async ({ student, card }) => {
  await activate(student, typed(card))
  expect(await activate(await signInAs("student"), typed(card))).toMatchObject(refusal("Cette carte a déjà été utilisée."))
  expect((await cardOf(card.id)).student_id).toBe(student.user.id)
})

check("une carte annulée est refusée", async ({ student, card }) => {
  const { id: byId } = await create("users", { role: "team" })
  await cardRepository().cancel({ cardId: Number(card.id), byId, reason: "perdue", at: new Date() })
  expect(await activate(student, typed(card))).toMatchObject(refusal("Cette carte n'est plus valable. Rapporte-la au point relais."))
})

check("un code inconnu est refusé, rien ne change, la page est rendue à jour", async ({ student }) => {
  const reply = await activate(student, "zzzz zzzz zzzz")
  expect(reply.status).toBe(422)
  expect(reply.json).toEqual({
    errors: { code: [UNKNOWN] },
    access: { status: "blocked", daysLeft: 0, subscribedUntil: null },
    relayPoints: [],
  })
  expect(await cards().where("state", "=", "issued").execute()).toHaveLength(15)
})

check("un code absent ou qui n'est pas un texte est refusé comme un code inconnu", async ({ student }) => {
  for (const code of [undefined, ["a"], { a: "b" }]) expect(await activate(student, code)).toMatchObject(refusal(UNKNOWN))
})

check("un élève déjà abonné qui saisit une 2e carte la laisse disponible pour un camarade", async ({ student, card, second }) => {
  await activate(student, typed(card))
  const reply = await activate(student, typed(second))
  expect(reply).toMatchObject(refusal(ALREADY))
  expect(reply.json.access.status).toBe("subscribed")
  expect((await cardOf(second.id)).state).toBe("issued")
})

check("le 6e essai en 10 minutes est refusé sans être évalué ; un autre élève n'est pas freiné", async ({ student, card }) => {
  for (let n = 0; n < 5; n++) expect((await activate(student, "zzzz zzzz zzzz")).status).toBe(422)
  const reply = await activate(student, typed(card))
  expect(reply).toMatchObject(refusal("Trop de tentatives. Réessaie dans quelques minutes.", 429))
  expect(reply.json.access.status).toBe("blocked")
  expect((await cardOf(card.id)).state).toBe("issued")

  const other = await signInAs("student")
  expect((await activate(other, typed(card))).json).toMatchObject({ redirect: "/abonnement" })
  expect((await cardOf(card.id)).student_id).toBe(other.user.id)
})

check("un enseignant, la direction et l'équipe reçoivent 403 sans rien activer", async ({ card }) => {
  await expectRights(`POST ${PATH}`, { teacher: 403, school_admin: 403, team: 403 }, { body: { code: typed(card) } })
  expect((await cardOf(card.id)).state).toBe("issued")
})

check("activer une carte sans être connecté mène à la connexion, rien n'est activé", async ({ card }) => {
  expect(await visitor().post(PATH, { code: typed(card) })).toMatchObject({ status: 401, json: { redirect: "/login" } })
  expect((await cardOf(card.id)).state).toBe("issued")
})

check("une carte activée entre-temps (course) rend « déjà abonné jusqu'au … » avec la date", async ({ student, card, second }) => {
  await cardRepository().activate({ cardId: Number(second.id), studentId: student.user.id, schoolId: null, at: new Date() })
  // Le use case a lu « pas encore abonné » : le dépôt, lui, trouve l'abonnement posé entre-temps.
  vi.spyOn(CardRepository.prototype, "subscribedUntil").mockResolvedValueOnce(null)
  expect(await activate(student, typed(card))).toMatchObject(refusal(ALREADY))
  expect((await cardOf(card.id)).state).toBe("issued")
})

check("un échec sans erreur nommée reçoit le message de son code", async ({ student, card }) => {
  vi.spyOn(ActivateCard.prototype, "call").mockResolvedValue(failure("conflict"))
  const reply = await activate(student, typed(card))
  expect(reply.status).toBe(422)
  expect(reply.json.errors.code[0]).toMatch(/\S/)
  expect(reply.json.errors.code[0]).not.toMatch(/errors\.codes/)
})

check("un refus de la policy du use case rend 403, sans rien activer", async ({ student, card }) => {
  vi.spyOn(ActivateCard.prototype, "call").mockResolvedValue(failure("forbidden"))
  expect((await activate(student, typed(card))).status).toBe(403)
  expect((await cardOf(card.id)).state).toBe("issued")
})

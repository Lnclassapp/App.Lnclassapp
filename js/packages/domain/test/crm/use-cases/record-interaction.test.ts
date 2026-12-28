import { describe, expect, it } from "vitest"
import { ManageCrmPolicy } from "../../../src/crm/policies/manage-crm-policy.ts"
import type { FollowUpRepositoryPort } from "../../../src/crm/ports/follow-up-repository-port.ts"
import type { InteractionRepositoryPort } from "../../../src/crm/ports/interaction-repository-port.ts"
import { RecordInteraction, type RecordInteractionInput } from "../../../src/crm/use-cases/record-interaction.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { failure, success } from "../../../src/shared/result.ts"
import type { TransactionPort } from "../../../src/shared/transaction-port.ts"
import { granted, refusal, stub } from "../../billing/fakes.ts"
import { CONTENT, FIELD, followUp } from "../fakes.ts"

const NOW = new Date("2026-11-05T10:00:00Z")
const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000)
const DAY = 24 * 60
const FOLLOW_UP = { dueOn: "2026-11-08", assigneeId: 7, reason: " Envoyer la plaquette " } as const

type Refusals = { interaction?: boolean; followUp?: boolean; database?: boolean; crash?: boolean }

const record = async (values: Partial<RecordInteractionInput> = {}, refuses: Refusals = {}) => {
  const created: Parameters<InteractionRepositoryPort["create"]>[0][] = []
  const scheduled: Parameters<FollowUpRepositoryPort["create"]>[0][] = []
  const interactions = stub<InteractionRepositoryPort>({
    create: async (input) => {
      if (refuses.interaction) return failure("not_found")
      if (refuses.crash) throw new Error("panne")
      created.push(input)
      return success({ ...input.interaction, publicId: `int-${created.length}` })
    },
  })
  const followUps = stub<FollowUpRepositoryPort>({
    create: async (input) => {
      if (refuses.followUp) return failure("not_found")
      scheduled.push(input)
      return success(input.followUp.with({ publicId: `fup-${scheduled.length}` }))
    },
  })
  const undone = { count: 0 }
  // Comme la vraie : une exception qui n'est pas un refus de la base annule tout et remonte.
  const transaction = stub<TransactionPort>({
    attempt: async (block) => {
      if (refuses.database) return failure("conflict", { base: ["write_failed"] })
      try {
        return success(await block())
      } catch (error) {
        undone.count += 1
        throw error
      }
    },
  })
  const useCase = new RecordInteraction({ interactions, followUps, policy: new ManageCrmPolicy(), transaction, clock: fixedClock(NOW) })
  const input = { actor: FIELD, schoolId: 31, kind: "call", outcome: "positive", note: "Directrice intéressée", ...values }
  return { result: await useCase.call(input), created, scheduled, undone }
}

describe("RecordInteraction", () => {
  it("CA-11 : un appel est gardé avec son auteur, daté de maintenant, source manuelle", async () => {
    const { result, created, scheduled } = await record()
    const interaction = {
      publicId: "int-1",
      schoolId: 31,
      authorId: 7,
      kind: "call",
      occurredAt: NOW,
      contactId: null,
      contactName: null,
      outcome: "positive",
      nextStep: null,
      note: "Directrice intéressée",
      source: "manual",
    }
    expect(granted(result)).toEqual({ interaction, followUp: null })
    expect(created).toEqual([{ interaction: { ...interaction, publicId: null }, contactPublicId: null }])
    expect(scheduled).toEqual([])
  })

  it("interlocuteur, suite et source « dictation » sont gardés ; un texte vide devient absent", async () => {
    const { result, created } = await record({
      contactPublicId: "ctc-4",
      contactName: "Mme Kouassi",
      nextStep: " Envoyer la plaquette ",
      note: " ",
      source: "dictation",
    })
    expect(granted(result).interaction).toMatchObject({
      contactName: "Mme Kouassi",
      nextStep: "Envoyer la plaquette",
      note: null,
      source: "dictation",
    })
    expect(created[0]?.contactPublicId).toBe("ctc-4")
  })

  it("la relance est créée ouverte, pour la même école, liée à l'échange par son identifiant public, et rendue", async () => {
    const { result, scheduled } = await record({ followUp: FOLLOW_UP })
    const created = followUp({ publicId: null, assigneeId: 7, dueOn: "2026-11-08", reason: "Envoyer la plaquette" })
    expect(scheduled).toEqual([{ followUp: created, interactionPublicId: "int-1" }])
    expect(granted(result).followUp?.publicId).toBe("fup-1")
  })

  it.each<[string, Partial<RecordInteractionInput>, string]>([
    ["type inconnu", { kind: "email" }, "kind"],
    ["issue inconnue", { outcome: "great" }, "outcome"],
    ["source inconnue", { source: "import" }, "source"],
    ["note de 2 001 caractères", { note: "a".repeat(2001) }, "note"],
    ["suite de 201 caractères", { nextStep: "a".repeat(201) }, "next_step"],
    ["nom de 81 caractères", { contactName: "a".repeat(81) }, "contact_name"],
    ["dans deux jours", { occurredAt: later(2 * DAY) }, "occurred_at"],
    ["dans plus de cinq minutes", { occurredAt: later(5.1) }, "occurred_at"],
    ["il y a plus d'un an", { occurredAt: later(-367 * DAY) }, "occurred_at"],
    ["relance dans le passé", { followUp: { ...FOLLOW_UP, dueOn: "2026-11-04" } }, "follow_up_due_on"],
    ["relance sans date", { followUp: { ...FOLLOW_UP, dueOn: null } }, "follow_up_due_on"],
    ["relance sans raison", { followUp: { ...FOLLOW_UP, reason: " " } }, "follow_up_reason"],
    ["raison de 201 caractères", { followUp: { ...FOLLOW_UP, reason: "a".repeat(201) } }, "follow_up_reason"],
  ])("%s : refusé, rien n'est écrit", async (_title, values, field) => {
    const { result, created, scheduled } = await record(values)
    expect([refusal(result), created, scheduled]).toEqual([["invalid", { [field]: ["invalid"] }], [], []])
  })

  it("toutes les erreurs sont rendues ensemble", async () => {
    const { result } = await record({ kind: null, note: "a".repeat(2001), followUp: { dueOn: null, assigneeId: 7, reason: null } })
    expect(Object.keys(refusal(result)[1])).toEqual(["kind", "note", "follow_up_due_on", "follow_up_reason"])
  })

  it.each([later(5), later(-366 * DAY)])("les bornes de date sont acceptées : %s", async (occurredAt) => {
    expect(granted((await record({ occurredAt })).result).interaction.occurredAt).toEqual(occurredAt)
  })

  it("une relance peut être due aujourd'hui", async () => {
    expect((await record({ followUp: { ...FOLLOW_UP, dueOn: "2026-11-05" } })).result.ok).toBe(true)
  })

  it("une relance refusée par le dépôt annule l'échange", async () => {
    const { result, undone } = await record({ followUp: FOLLOW_UP }, { followUp: true })
    expect([refusal(result), undone.count]).toEqual([["not_found", {}], 1])
  })

  it("un échange refusé par le dépôt (contact inconnu) ne crée pas de relance", async () => {
    const { result, scheduled } = await record({ contactPublicId: "nope", followUp: FOLLOW_UP }, { interaction: true })
    expect([refusal(result), scheduled]).toEqual([["not_found", {}], []])
  })

  it("une transaction refusée par la base est rendue telle quelle", async () => {
    expect(refusal((await record({}, { database: true })).result)).toEqual(["conflict", { base: ["write_failed"] }])
  })

  it("une panne n'est jamais avalée", async () => {
    await expect(record({}, { crash: true })).rejects.toThrow("panne")
  })

  it("un rôle hors admin et field est refusé", async () => {
    const { result, created } = await record({ actor: CONTENT })
    expect([refusal(result), created]).toEqual([["forbidden", {}], []])
  })
})

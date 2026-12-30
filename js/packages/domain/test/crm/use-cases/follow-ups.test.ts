import { describe, expect, it } from "vitest"
import type { FollowUp } from "../../../src/crm/entities/follow-up.ts"
import { ManageCrmPolicy } from "../../../src/crm/policies/manage-crm-policy.ts"
import type { FollowUpRepositoryPort } from "../../../src/crm/ports/follow-up-repository-port.ts"
import { CompleteFollowUp } from "../../../src/crm/use-cases/complete-follow-up.ts"
import { ReassignFollowUp } from "../../../src/crm/use-cases/reassign-follow-up.ts"
import { ScheduleFollowUp } from "../../../src/crm/use-cases/schedule-follow-up.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { success } from "../../../src/shared/result.ts"
import { granted, refusal, stub } from "../../billing/fakes.ts"
import { assignable, CONTENT, FIELD, followUp, member } from "../fakes.ts"

const NOW = new Date("2026-11-05T09:00:00Z")
const DONE = followUp({ status: "done", doneAt: new Date("2026-11-05T08:00:00Z"), doneById: 7 })
const policy = new ManageCrmPolicy()

/** Un dépôt qui tient une relance et garde ce qu'on lui demande d'écrire. */
const repository = (row: FollowUp = followUp()) => {
  const writes: object[] = []
  const followUps = stub<FollowUpRepositoryPort>({
    findByPublicId: async ({ publicId }) => (publicId === row.publicId ? row : null),
    complete: async (input) => {
      writes.push(input)
      return success(row.with({ status: "done", doneAt: input.at, doneById: input.byId }))
    },
    reassign: async (input) => {
      writes.push(input)
      return success(row.with({ assigneeId: input.assigneeId }))
    },
    create: async (input) => {
      writes.push(input.followUp)
      return success(input.followUp.with({ publicId: "fu-new" }))
    },
  })
  return { followUps, writes }
}

describe("CompleteFollowUp", () => {
  const complete = async (row: FollowUp, actor = member("field", 8), publicId = "fu-1") => {
    const { followUps, writes } = repository(row)
    return { result: await new CompleteFollowUp({ followUps, policy, clock: fixedClock(NOW) }).call({ actor, publicId }), writes }
  }

  it("une relance ouverte est faite, par l'acteur, maintenant", async () => {
    const { result, writes } = await complete(followUp())
    expect(granted(result).status).toBe("done")
    expect(writes).toEqual([{ publicId: "fu-1", byId: 8, at: NOW }])
  })

  it("CA-13 : une relance déjà faite est rendue telle quelle, sans seconde écriture", async () => {
    const { result, writes } = await complete(DONE)
    expect([granted(result), writes]).toEqual([DONE, []])
  })

  it("une relance inconnue est introuvable, un membre content est refusé", async () => {
    expect(refusal((await complete(followUp(), FIELD, "nope")).result)).toEqual(["not_found", {}])
    const { result, writes } = await complete(followUp(), CONTENT)
    expect([refusal(result), writes]).toEqual([["forbidden", {}], []])
  })
})

describe("ReassignFollowUp", () => {
  type Options = {
    actor?: ReturnType<typeof member>
    ownerId?: number | null
    row?: FollowUp
    publicId?: string
    assigneeId?: number | null
  }
  const ADMIN = member("admin", 1)

  const reassign = async ({ actor = ADMIN, ownerId = null, row = followUp(), publicId = "fu-1", assigneeId = 8 }: Options = {}) => {
    const { followUps, writes } = repository(row)
    const useCase = new ReassignFollowUp({ followUps, owners: { ownerId: async () => ownerId }, policy, assignable: assignable(7, 8, 9) })
    return { result: await useCase.call({ actor, publicId, assigneeId }), writes }
  }

  it.each<[string, Options]>([
    ["un admin", {}],
    ["le membre field responsable de l'école", { actor: FIELD, ownerId: 7 }],
  ])("CA-14 : %s réattribue la relance", async (_title, options) => {
    const { result, writes } = await reassign(options)
    expect(granted(result).assigneeId).toBe(8)
    expect(writes).toEqual([{ publicId: "fu-1", assigneeId: 8 }])
  })

  it.each<[string, Options, string, object]>([
    ["CA-14 : un membre field d'une école d'un autre", { actor: FIELD, ownerId: 9 }, "forbidden", {}],
    ["un membre field, école sans responsable", { actor: FIELD }, "forbidden", {}],
    ["un destinataire non attribuable", { assigneeId: 99 }, "invalid", { assignee_id: ["invalid"] }],
    ["aucun destinataire", { assigneeId: null }, "invalid", { assignee_id: ["invalid"] }],
    ["une relance déjà faite", { row: DONE }, "not_found", {}],
    ["une relance inconnue", { publicId: "nope" }, "not_found", {}],
    ["un membre content", { actor: CONTENT }, "forbidden", {}],
  ])("%s : refus, rien n'est écrit", async (_title, options, code, errors) => {
    const { result, writes } = await reassign(options)
    expect([refusal(result), writes]).toEqual([[code, errors], []])
  })

  it("isAllowed est la règle que partagent les écrans", () => {
    const allowed = [
      { actor: ADMIN, ownerId: null },
      { actor: FIELD, ownerId: 7 },
      { actor: FIELD, ownerId: 9 },
      { actor: FIELD, ownerId: null },
    ].map(ReassignFollowUp.isAllowed)
    expect(allowed).toEqual([true, true, false, false])
  })
})

describe("ScheduleFollowUp", () => {
  const schedule = async (values: Partial<Parameters<ScheduleFollowUp["call"]>[0]> = {}) => {
    const { followUps, writes } = repository()
    const input = { actor: FIELD, schoolId: 31, assigneeId: 7, dueOn: "2026-11-06" as const, reason: "Rappeler la direction", ...values }
    return { result: await new ScheduleFollowUp({ followUps, policy, assignable: assignable(7, 8) }).call(input), writes }
  }

  it("crée une relance ouverte, signée par l'acteur, raison nettoyée", async () => {
    const { result, writes } = await schedule({ reason: "  Rappeler   la direction \n" })
    expect(granted(result).publicId).toBe("fu-new")
    expect(writes).toEqual([followUp({ publicId: null, assigneeId: 7, reason: "Rappeler la direction" })])
  })

  it("elle peut être confiée à un autre membre ; la raison va jusqu'à 200 caractères", async () => {
    expect(granted((await schedule({ assigneeId: 8, reason: "x".repeat(200) })).result).assigneeId).toBe(8)
  })

  it.each<[string, Parameters<typeof schedule>[0], string, object]>([
    ["une raison vide", { reason: "   " }, "invalid", { reason: ["blank"] }],
    ["une raison de 201 caractères", { reason: "x".repeat(201) }, "invalid", { reason: ["too_long"] }],
    ["sans date", { dueOn: null }, "invalid", { due_on: ["blank"] }],
    ["un destinataire non attribuable", { assigneeId: 99 }, "invalid", { assignee_id: ["invalid"] }],
    [
      "tout faux à la fois",
      { reason: null, dueOn: null, assigneeId: null },
      "invalid",
      { reason: ["blank"], due_on: ["blank"], assignee_id: ["invalid"] },
    ],
    ["un membre content", { actor: CONTENT }, "forbidden", {}],
  ])("%s : refus, rien n'est écrit", async (_title, values, code, errors) => {
    const { result, writes } = await schedule(values)
    expect([refusal(result), writes]).toEqual([[code, errors], []])
  })
})

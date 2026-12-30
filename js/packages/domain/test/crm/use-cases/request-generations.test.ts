import { beforeEach, describe, expect, it } from "vitest"
import { BriefingPrompt } from "../../../src/crm/entities/briefing-prompt.ts"
import { PedagogyReportPrompt } from "../../../src/crm/entities/pedagogy-report-prompt.ts"
import { WhatsappDraftPrompt } from "../../../src/crm/entities/whatsapp-draft-prompt.ts"
import { ManageCrmPolicy } from "../../../src/crm/policies/manage-crm-policy.ts"
import { RequestBriefing } from "../../../src/crm/use-cases/request-briefing.ts"
import { RequestPedagogyReport } from "../../../src/crm/use-cases/request-pedagogy-report.ts"
import { RequestWhatsappDraft } from "../../../src/crm/use-cases/request-whatsapp-draft.ts"
import type { GenerationDependencies } from "../../../src/crm/use-cases/start-generation.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { granted, refusal } from "../../billing/fakes.ts"
import { CONTENT, FakeGenerations, FIELD } from "../fakes.ts"

const NOW = new Date("2026-11-05T10:00:00Z")
const policy = new ManageCrmPolicy()
const minutesAgo = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000)

const briefing = (activeStudentsCount = 5) =>
  new BriefingPrompt({
    schoolId: 7,
    schoolName: "Lycée",
    drenaName: "Abidjan 1",
    stage: "prospect",
    accountsCount: 1,
    activeStudentsCount,
    lastActivityOn: null,
    contactPositions: [],
    interactions: [],
    followUps: [],
  })
const report = (activeStudentsCount = 5, assignmentsCount = 2) =>
  new PedagogyReportPrompt({
    schoolId: 7,
    activeStudentsCount,
    assignmentsCount,
    submissionRate: 50,
    averagePercent: 70,
    subjects: [],
    gaps: [],
  })
const draft = (reason = "Rappeler pour le devis", followUpId = 9) =>
  new WhatsappDraftPrompt({
    schoolId: 7,
    followUpId,
    followUpPublicId: "known",
    schoolName: "Lycée",
    drenaName: "Abidjan 1",
    reason,
    dueOn: "2026-11-06",
    interactions: [],
  })

/** Les faits rendus pour l'identifiant « known », et le nombre de lectures. */
const inputsOf = <Prompt>(prompt: Prompt) => {
  const inputs = {
    prompt,
    calls: 0,
    call: async ({ publicId }: { publicId: string }) => {
      inputs.calls += 1
      return publicId === "known" ? inputs.prompt : null
    },
  }
  return inputs
}

const subjects = {
  briefing: (deps: GenerationDependencies) => {
    const inputs = inputsOf(briefing())
    const useCase = new RequestBriefing({ ...deps, inputs, policy })
    const change = () => {
      inputs.prompt = briefing(6)
    }
    return { inputs, change, followUpId: null, call: (actor: Actor | null, id: string) => useCase.call({ actor, schoolPublicId: id }) }
  },
  pedagogy_report: (deps: GenerationDependencies) => {
    const inputs = inputsOf(report())
    const useCase = new RequestPedagogyReport({ ...deps, inputs, policy })
    const change = () => {
      inputs.prompt = report(6)
    }
    return { inputs, change, followUpId: null, call: (actor: Actor | null, id: string) => useCase.call({ actor, schoolPublicId: id }) }
  },
  whatsapp_draft: (deps: GenerationDependencies) => {
    const inputs = inputsOf(draft())
    const useCase = new RequestWhatsappDraft({ ...deps, inputs, policy })
    const change = () => {
      inputs.prompt = draft("Relancer pour la démo")
    }
    return { inputs, change, followUpId: 9, call: (actor: Actor | null, id: string) => useCase.call({ actor, followUpPublicId: id }) }
  },
}

let generations: FakeGenerations
let enqueued: string[]
let accepting: boolean
let logged: string[]
let deps: GenerationDependencies

beforeEach(() => {
  generations = new FakeGenerations()
  enqueued = []
  accepting = true
  logged = []
  deps = {
    generations,
    enqueue: async (publicId) => {
      enqueued.push(publicId)
      return accepting
    },
    logger: { error: (message) => logged.push(message) },
    clock: fixedClock(NOW),
  }
})

describe.each(["briefing", "pedagogy_report", "whatsapp_draft"] as const)("demande de %s", (kind) => {
  const setup = (overrides: Partial<GenerationDependencies> = {}) => {
    const subject = subjects[kind]({ ...deps, ...overrides })
    return { ...subject, request: (actor: Actor | null = FIELD) => subject.call(actor, "known") }
  }

  it("la génération en attente est créée avec l'empreinte des faits, puis confiée à la file", async () => {
    const { request, inputs, followUpId } = setup()
    const { generation, reused } = granted(await request())
    expect(reused).toBe(false)
    expect(generation).toMatchObject({
      publicId: "gen-1",
      kind,
      status: "pending",
      requestedById: 7,
      schoolId: 7,
      followUpId,
      inputFingerprint: inputs.prompt.fingerprint,
    })
    expect(enqueued).toEqual(["gen-1"])
  })

  it("CA-22 : sans fait nouveau, la dernière réponse est réaffichée sans rappeler le modèle", async () => {
    const { request } = setup()
    await request()
    await generations.complete({ publicId: "gen-1", content: "Ligne 1" })
    const { generation, reused } = granted(await request())
    expect([reused, generation?.publicId, generations.rows.length, enqueued]).toEqual([true, "gen-1", 1, ["gen-1"]])
  })

  it("un fait changé fait une nouvelle génération", async () => {
    const { request, change } = setup()
    await request()
    await generations.complete({ publicId: "gen-1", content: "Ligne 1" })
    change()
    const { generation, reused } = granted(await request())
    expect([reused, generation?.publicId, enqueued]).toEqual([false, "gen-2", ["gen-1", "gen-2"]])
  })

  it("une génération en échec n'est pas réutilisée", async () => {
    const { request } = setup()
    await request()
    await generations.markFailed({ publicId: "gen-1", errorCode: "timeout", durationMs: 1 })
    expect(granted(await request()).reused).toBe(false)
    expect(enqueued).toEqual(["gen-1", "gen-2"])
  })

  it("une génération déjà en cours est montrée, pas lancée deux fois", async () => {
    const { request } = setup()
    await request()
    expect(granted(await request()).generation?.publicId).toBe("gen-1")
    expect(enqueued).toEqual(["gen-1"])
  })

  it("quand la file refuse, la génération est marquée en échec", async () => {
    accepting = false
    const { generation } = granted(await setup().request())
    expect(generation).toMatchObject({ status: "failed", errorCode: "provider_error", durationMs: 0 })
    expect(generations.rows).toEqual([generation])
  })

  it.each([CONTENT, null])("content et visiteur sont refusés avant toute lecture", async (actor) => {
    const { request, inputs } = setup()
    expect(refusal(await request(actor))).toEqual(["forbidden", {}])
    expect([inputs.calls, generations.rows, enqueued]).toEqual([0, [], []])
  })

  it("un sujet inconnu est introuvable", async () => {
    expect(refusal(await setup().call(FIELD, "nope"))).toEqual(["not_found", {}])
  })

  it.each<[number, string, string | null]>([
    [10, "gen-2", "timeout"],
    [1, "gen-1", null],
  ])("une attente de %d min : la demande rend %s", async (minutes, publicId, errorCode) => {
    const { request } = setup()
    await request()
    generations.change("gen-1", { createdAt: minutesAgo(minutes) })
    expect(granted(await request()).generation?.publicId).toBe(publicId)
    expect(generations.rows[0]?.errorCode).toBe(errorCode)
  })

  it("la file refuse et l'échec ne peut pas s'écrire : indisponible, l'identifiant est journalisé", async () => {
    accepting = false
    generations.unwritable = true
    expect(refusal(await setup().request())).toEqual(["unavailable", { reason: ["provider_error"] }])
    expect(logged).toEqual([`[crm.generation] ${kind} gen-1 : file refusée, mark_failed impossible (error_code=provider_error)`])
  })

  it("sans journal, c'est toujours indisponible", async () => {
    accepting = false
    generations.unwritable = true
    expect(refusal(await setup({ logger: null }).request())[0]).toBe("unavailable")
  })

  it("un conflit sans attente à montrer est un conflit", async () => {
    generations.conflictOnly = true
    expect(refusal(await setup().request())).toEqual(["conflict", {}])
  })
})

it("CA-30 : une école sans activité ne crée rien et n'appelle jamais le modèle", async () => {
  const { inputs, call } = subjects.pedagogy_report(deps)
  inputs.prompt = report(0, 0)
  expect(granted(await call(FIELD, "known"))).toEqual({ generation: null, reused: false })
  expect([generations.rows, enqueued]).toEqual([[], []])
})

it("un brouillon en cours pour une autre relance de l'école est un conflit", async () => {
  const { inputs, call } = subjects.whatsapp_draft(deps)
  await call(FIELD, "known")
  inputs.prompt = draft(undefined, 10)
  expect(refusal(await call(FIELD, "known"))).toEqual(["conflict", {}])
  expect(enqueued).toEqual(["gen-1"])
})

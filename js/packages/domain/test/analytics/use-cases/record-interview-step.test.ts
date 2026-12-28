import { expect, test } from "vitest"
import { UserInterview } from "../../../src/analytics/entities/user-interview.ts"
import { ReadCockpitPolicy } from "../../../src/analytics/policies/read-cockpit-policy.ts"
import type { UserInterviewPort } from "../../../src/analytics/ports/user-interview-port.ts"
import { RecordInterviewStep } from "../../../src/analytics/use-cases/record-interview-step.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { director, student, teacher, team, usage } from "../fakes.ts"

const NOW = new Date("2026-12-10T14:05:00Z")
const VERSION = new Date("2026-12-10T09:00:00Z")

class FakeInterviews implements UserInterviewPort {
  readonly saves: Parameters<UserInterviewPort["save"]>[0][] = []
  readonly #existing: UserInterview | null
  readonly #stale: boolean

  constructor({ notes = null, stale = false }: { notes?: string | null; stale?: boolean } = {}) {
    this.#existing = notes === null ? null : new UserInterview({ userId: 41, notes })
    this.#stale = stale
  }
  async find() {
    return this.#existing
  }
  async save(input: Parameters<UserInterviewPort["save"]>[0]) {
    this.saves.push(input)
    return this.#stale ? null : input.interview
  }
}

type Input = Partial<Parameters<RecordInterviewStep["call"]>[0]>
const run = (interviews: FakeInterviews, step: string | null, notes: unknown = null, input: Input = {}) =>
  new RecordInterviewStep({
    users: { find: async ({ publicId }) => (publicId === "pub-1" ? usage(41, publicId) : null) },
    interviews,
    policy: new ReadCockpitPolicy(),
    clock: fixedClock(NOW),
  }).call({ actor: team, publicId: "pub-1", step, notes, ...input })

test("contacted écrit la date de contact et l'équipier", async () => {
  const interviews = new FakeInterviews()
  expect((await run(interviews, "contacted")).ok).toBe(true)
  expect(interviews.saves).toMatchObject([{ interview: { userId: 41, contactedAt: NOW, interviewedAt: null, updatedById: 1 } }])
})

test.each([
  ["interviewed garde les notes saisies", "interviewed", null, "Aime les quiz", "Aime les quiz"],
  ["interviewed sans notes garde celles d'avant", "interviewed", "avant", "", "avant"],
  ["contacted écrit des notes différentes", "contacted", "avant", "Appel prévu mardi", "Appel prévu mardi"],
  ["contacted laisse des notes identiques", "contacted", "avant", "avant", "avant"],
  ["contacted laisse les notes sans saisie", "contacted", "avant", "", "avant"],
  ["contacted laisse les notes sur des espaces seules", "contacted", "avant", " \u00a0\n", "avant"],
  ["un texte vide efface les notes", "notes", "avant", "", ""],
  ["2 000 caractères sont acceptés", "notes", null, "a".repeat(2000), "a".repeat(2000)],
])("%s", async (_title, step, before, notes, after) => {
  const interviews = new FakeInterviews({ notes: before })
  expect((await run(interviews, step, notes)).ok).toBe(true)
  expect(interviews.saves.map(({ interview }) => interview.notes)).toEqual([after])
})

test("notes n'écrit que les notes", async () => {
  expect(await run(new FakeInterviews(), "notes", "Appel à refaire")).toMatchObject({ value: { state: "none", notes: "Appel à refaire" } })
})

test("la version lue à l'ouverture va au port ; périmée, c'est un conflit", async () => {
  const interviews = new FakeInterviews()
  await run(interviews, "notes", "x", { expectedUpdatedAt: VERSION })
  await run(interviews, "notes", "x", { expectedUpdatedAt: null })
  await run(interviews, "notes", "x")
  expect(interviews.saves.map((save) => ("expectedUpdatedAt" in save ? save.expectedUpdatedAt : "sans contrôle"))).toEqual([
    VERSION,
    null,
    "sans contrôle",
  ])
  expect(await run(new FakeInterviews({ stale: true }), "notes", "y", { expectedUpdatedAt: VERSION })).toEqual({
    ok: false,
    code: "conflict",
    errors: { base: ["conflict"] },
  })
})

test.each<[string, string | null, unknown, Input, Record<string, unknown>]>([
  ["2 001 caractères", "interviewed", "a".repeat(2001), {}, { code: "invalid", errors: { notes: ["too_long"] } }],
  ["notes sans texte", "notes", null, {}, { code: "invalid", errors: { step: ["notes_required"] } }],
  ["notes en liste", "notes", ["x"], {}, { code: "invalid" }],
  ["notes en objet", "notes", { a: 1 }, {}, { code: "invalid" }],
  ["notes en nombre", "notes", 12, {}, { code: "invalid" }],
  ["étape inconnue", "deleted", null, {}, { code: "invalid", errors: { step: ["unknown"] } }],
  ["sans étape", null, null, {}, { code: "invalid" }],
  ["personne inconnue", "contacted", null, { publicId: "nope" }, { code: "not_found" }],
  ["sans personne", "contacted", null, { publicId: null }, { code: "not_found" }],
  ["enseignant", "contacted", null, { actor: teacher }, { code: "forbidden" }],
  ["élève", "contacted", null, { actor: student }, { code: "forbidden" }],
  ["direction", "contacted", null, { actor: director }, { code: "forbidden" }],
  ["visiteur", "contacted", null, { actor: null }, { code: "forbidden" }],
])("refus sans écriture : %s", async (_title, step, notes, input, expected) => {
  const interviews = new FakeInterviews({ notes: "avant" })
  expect(await run(interviews, step, notes, input)).toMatchObject({ ok: false, ...expected })
  expect(interviews.saves).toEqual([])
})

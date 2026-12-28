import { beforeEach, describe, expect, it } from "vitest"
import { Essential } from "../../../src/catalog/entities/essential.ts"
import type { Hash } from "../../../src/catalog/entities/ruby-text.ts"
import { ManageContentPolicy } from "../../../src/catalog/policies/manage-content-policy.ts"
import type { EssentialRepositoryPort } from "../../../src/catalog/ports/essential-repository-port.ts"
import { CorrectNotionText, type NotionText } from "../../../src/catalog/use-cases/correct-notion-text.ts"
import type { Actor } from "../../../src/identity/entities/actor.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { NaturalKey } from "../../../src/shared/natural-key.ts"
import { FakeAuditLog, FakeTransaction, OtherRefusal, Refused, stub, teacher, team } from "../../school/fakes.ts"
import { codeOf, essential, NOW, okValue, outcome } from "../fakes.ts"

const SHEET: Hash = {
  remember: "Retiens.",
  method: ["Étape 1", "Étape 2"],
  example: { statement: "Énoncé", steps: ["Pas 1", "Pas 2"] },
  pitfall: "Piège.",
  figure: "thales",
  practice: { kept: true },
}

describe("CorrectNotionText", () => {
  let stored: Essential[]
  let sheet: Hash
  let written: { id: number; name: string; sheet: Hash; at: Date }[]
  let locked: number[]
  let auditLog: FakeAuditLog

  beforeEach(() => {
    stored = [
      essential({ id: 10, slug: "thales", name: "Thalès", status: "published" }),
      essential({ id: 11, slug: "pythagore", name: "Pythagore", status: "published" }),
    ]
    sheet = SHEET
    written = []
    locked = []
    auditLog = new FakeAuditLog()
  })

  const correct = (
    changes: Partial<NotionText> = {},
    { slug = "thales", actor = team("content") }: { slug?: string; actor?: Actor } = {},
  ) => {
    const essentials = stub<EssentialRepositoryPort>({
      findBySlug: async (input) => stored.find((item) => item.slug === input.slug) ?? null,
      lock: async ({ id }) => {
        locked.push(id)
      },
      sheetOf: async () => sheet,
      idsByName: async ({ courseId }) =>
        new Map(stored.filter((item) => item.courseId === courseId).map(({ name, id }) => [NaturalKey.normalize(name), id])),
      correctText: async (input) => {
        if (input.name === "Collision") throw new Refused()
        if (input.name === "Refus") throw new OtherRefusal()
        written.push(input)
        stored = stored.map((item) => (item.id === input.id ? new Essential({ ...item, name: input.name }) : item))
      },
    })
    const text: NotionText = {
      name: "Thalès corrigé",
      remember: "Retiens bien.",
      methodSteps: ["Étape un", "Étape deux"],
      exampleStatement: "Énoncé corrigé",
      exampleSteps: ["Pas un", "Pas deux"],
      pitfall: "Piège corrigé.",
      ...changes,
    }
    return new CorrectNotionText({
      essentials,
      auditLog,
      transaction: new FakeTransaction(),
      policy: new ManageContentPolicy(),
      clock: fixedClock(NOW),
    }).call({ actor, slug, text })
  }

  it("l'équipe corrige le texte d'une notion publiée ; l'entraînement, la figure et les autres clés restent ; au journal", async () => {
    expect(okValue(await correct())?.name).toBe("Thalès corrigé")
    expect(written).toEqual([
      {
        id: 10,
        name: "Thalès corrigé",
        sheet: {
          remember: "Retiens bien.",
          method: ["Étape un", "Étape deux"],
          example: { statement: "Énoncé corrigé", steps: ["Pas un", "Pas deux"] },
          pitfall: "Piège corrigé.",
          figure: "thales",
          practice: { kept: true },
        },
        at: NOW,
      },
    ])
    expect(locked).toEqual([10])
    expect(auditLog.events).toEqual([
      { action: "content.corrected", actorId: 7, at: NOW, subjectType: "Essential", subjectId: 10, metadata: { slug: "thales" } },
    ])
  })

  it("hors équipe : forbidden ; une notion inconnue : not_found", async () => {
    expect(codeOf(await correct({}, { actor: teacher() }))).toBe("forbidden")
    expect(codeOf(await correct({}, { slug: "inconnue" }))).toBe("not_found")
    expect(written).toEqual([])
  })

  it.each<[string, Partial<NotionText>, Record<string, string[]>]>([
    [
      "une étape de méthode en plus : la structure reste à l'import",
      { methodSteps: ["Un", "Deux", "Trois"] },
      { base: ["structure_changed"] },
    ],
    ["une étape d'exemple en moins", { exampleSteps: ["Un"] }, { base: ["structure_changed"] }],
    ["un texte vide", { remember: "  " }, { remember: ["blank"] }],
    ["un texte trop long", { pitfall: "x".repeat(1_201) }, { pitfall: ["too_long"] }],
    ["une étape vide", { methodSteps: ["Un", ""] }, { "method[1]": ["blank"] }],
    ["un nom vide", { name: " " }, { name: ["blank"] }],
    ["un nom trop long", { name: "x".repeat(Essential.NAME_MAX + 1) }, { name: ["too_long"] }],
    ["le nom d'une autre notion de la leçon", { name: "pythagore" }, { name: ["taken"] }],
    ["deux renommages simultanés : l'index unique refuse le second", { name: "Collision" }, { name: ["taken"] }],
    ["une écriture refusée pour une autre raison", { name: "Refus" }, { base: ["write_failed"] }],
  ])("refus : %s", async (_, changes, errors) => {
    expect(outcome(await correct(changes))).toEqual(["invalid", errors])
    expect([written, auditLog.events]).toEqual([[], []])
  })

  it("une fiche déjà hors bornes dès l'import se lit en tête de la modale : réimporter", async () => {
    sheet = { ...SHEET, method: ["Seule étape"] }

    expect(outcome(await correct({ methodSteps: ["Seule étape corrigée"] }))).toEqual(["invalid", { base: ["reimport"] }])
    expect(written).toEqual([])
  })

  it("une notion sans fiche : rien à corriger, réimporter", async () => {
    sheet = {}

    expect(outcome(await correct())).toEqual(["invalid", { base: ["no_sheet"] }])
    expect(written).toEqual([])
  })

  it("une fiche sans exemple n'en reçoit pas", async () => {
    const { example: _, ...withoutExample } = SHEET
    sheet = withoutExample
    const result = await correct({ exampleSteps: [], exampleStatement: "" })

    expect(codeOf(result)).toBe("invalid")
    expect(result).toMatchObject({ errors: { "example.statement": ["blank"] } })
  })
})

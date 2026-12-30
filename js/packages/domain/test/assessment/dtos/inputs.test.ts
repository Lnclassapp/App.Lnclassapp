import { describe, expect, test } from "vitest"
import { AttemptInput, type AttemptInputFields } from "../../../src/assessment/dtos/attempt-input.ts"
import { CopyInput } from "../../../src/assessment/dtos/copy-input.ts"
import { OfflineCopyInput } from "../../../src/assessment/dtos/offline-copy-input.ts"
import type { ErrorRecord } from "../../../src/shared/errors.ts"

const input = (fields: AttemptInputFields = {}): AttemptInput =>
  new AttemptInput({ sessionPublicId: "SeSsIoN0000001", questionId: "12", ...fields })
const errorsOf = (dto: AttemptInput): ErrorRecord => (dto.isValid ? {} : dto.errors.toRecord())
const range = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, index) => from + index)

describe("réponse à une question", () => {
  test("les propositions cochées deviennent des entiers, sans case vide ni doublon", () => {
    expect(input({ answerIds: ["", "31", "7", "31", null] })).toMatchObject({ isValid: true, answerIds: [31, 7], questionId: 12 })
  })

  test("une seule proposition, envoyée par un bouton radio, se lit comme une liste", () => {
    expect(input({ answerIds: "4" }).answerIds).toEqual([4])
  })

  test("rien de coché : l'erreur est sur answer_ids", () => {
    expect(errorsOf(input({ answerIds: [""] }))).toEqual({ answer_ids: ["blank"] })
    expect(input({ answerIds: [""] }).answerIds).toEqual([])
    expect(input().answerIds).toEqual([])
  })

  test("une proposition qui n'est pas un nombre est ignorée, jamais convertie en 0", () => {
    expect(input({ answerIds: ["abc", "5", "0x3"] }).answerIds).toEqual([5])
  })

  // ADR-0091 §4.4
  test("un texte saisi suffit, sans proposition ; vide, trop long ou à l'octet nul, il est refusé", () => {
    expect(input({ responseText: "  Abidjan " })).toMatchObject({ isValid: true, responseText: "Abidjan" })
    expect(errorsOf(input({ responseText: " " }))).toEqual({ response_text: ["blank"] })
    expect(errorsOf(input({ responseText: "x".repeat(2000) }))).toEqual({})
    expect(errorsOf(input({ responseText: "x".repeat(2001) }))).toEqual({ response_text: [{ code: "text_too_long", count: 2000 }] })
    expect(errorsOf(input({ responseText: "Abi\0djan" }))).toEqual({ response_text: ["invalid"] })
    expect(errorsOf(input({ responseText: "Abi\ud800djan" }))).toEqual({ response_text: ["invalid"] })
    expect(input().responseText).toBeNull()
    expect(input({ responseText: null }).responseText).toBeNull()
  })

  test("un retour à la ligne posté (\\r\\n) compte pour un caractère, comme maxlength et le compteur", () => {
    const dto = input({ responseText: "x".repeat(995) + "\r\n".repeat(10) + "x".repeat(995) })

    expect(dto.isValid).toBe(true)
    expect(dto.responseText).toHaveLength(2000)
    expect(input({ responseText: "a\r\nb" }).responseText).toBe("a\nb")
  })

  test("les indices d'affichage gardent leur ordre et leurs doublons ; un indice illisible reste, en -1", () => {
    expect(input({ displayOrder: ["2", "0", "1", "0", "x", ""] })).toMatchObject({ isValid: true, displayOrder: [2, 0, 1, 0, -1, -1] })
    expect(input().displayOrder).toEqual([])
  })

  test("la question est exigée", () => {
    expect(errorsOf(new AttemptInput({ sessionPublicId: "SeSsIoN0000001", answerIds: ["1"] }))).toEqual({ question_id: ["blank"] })
  })
})

// ADR questions à plusieurs cases §4 : la saisie par case, lue champ par champ.
describe("réponse à plusieurs cases", () => {
  test("rangées par numéro de case, les cases sautées sont vides", () => {
    expect(input({ blanks: { "0": " 3 ", "2": "5" } })).toMatchObject({ isValid: true, blanks: ["3", "", "5"] })
    expect(input({ blanks: ["a", "b"] }).blanks).toEqual(["a", "b"])
  })

  test.each<[string, unknown]>([
    ["sept cases", Object.fromEntries(range(0, 6).map((index) => [String(index), "x"]))],
    ["une case hors bornes", { "6": "x" }],
    ["une clé qui n'est pas un nombre", { a: "x" }],
    ["une table dans une case", { "0": { "1": "x" } }],
    ["une liste dans une case", { "0": ["x"] }],
    ["un texte", "texte"],
  ])("refusée : %s", (_name, blanks) => {
    expect(input({ blanks }).isValid).toBe(false)
    expect(input({ blanks }).blanks).toEqual([])
  })

  test("trop longue, à l'octet nul ou mal encodée, l'erreur est celle de response_text", () => {
    expect(errorsOf(input({ blanks: { "0": "x".repeat(200) } }))).toEqual({})
    expect(errorsOf(input({ blanks: { "0": "x".repeat(201) } }))).toEqual({ response_text: [{ code: "text_too_long", count: 200 }] })
    expect(errorsOf(input({ blanks: { "0": "a\0b" } }))).toEqual({ response_text: ["invalid"] })
    expect(errorsOf(input({ blanks: { "0": "a\ud800b" } }))).toEqual({ response_text: ["invalid"] })
    expect(input({ blanks: { "0": "a\ud800b" } }).blanks).toEqual(["a\ud800b"])
  })
})

describe("copie entière", () => {
  const copy = (answers: unknown, sessionPublicId: string | null = "abc"): CopyInput => new CopyInput({ sessionPublicId, answers })

  test("une réponse par question, null quand elle est restée vide", () => {
    const read = copy({
      "1": { answer_ids: ["3", "4"] },
      "2": { answer_ids: [""] },
      "3": { response_text: "  " },
      "4": { display_order: ["", " "] },
      "5": {},
      "6": { response_text: "12" },
      "7": { display_order: ["1", "0"] },
    })

    expect(read.isValid).toBe(true)
    expect([...read.answers].map(([id, answer]) => [id, answer !== null])).toEqual(range(1, 7).map((id) => [id, [1, 6, 7].includes(id)]))
    expect(read.answers.get(1)?.answerIds).toEqual([3, 4])
    expect(read.answers.get(6)?.responseText).toBe("12")
  })

  test("une valeur qui n'est pas une table, ou une clé hors du champ lu, est une question vide", () => {
    const read = copy({ "1": "x", "2": { inconnu: "y" } })

    expect(read.isValid).toBe(true)
    expect([...read.answers.values()]).toEqual([null, null])
  })

  test("illisible : pas une table, trop de réponses, clé qui n'est pas un entier, session absente", () => {
    const many = (count: number): unknown => Object.fromEntries(range(1, count).map((id) => [String(id), {}]))

    expect(copy("x").isValid).toBe(false)
    expect(copy(many(CopyInput.MAX_ANSWERS)).isValid).toBe(true)
    expect(copy(many(CopyInput.MAX_ANSWERS + 1)).isValid).toBe(false)
    expect(copy({ abc: { answer_ids: ["1"] } }).isValid).toBe(false)
    expect(copy({}, null).isValid).toBe(false)
  })

  test("sans aucune réponse, elle est valide", () => {
    expect(copy({}).isValid).toBe(true)
  })

  test("elle lit les cases, en table ou en liste ; toutes vides, la question reste sans réponse", () => {
    const read = copy({
      "6": { blanks: { "0": "3", "1": "" } },
      "7": { blanks: ["3", ""] },
      "8": { blanks: { "0": " ", "1": "" } },
      "9": { blanks: [" ", ""] },
      "10": { blanks: "texte" },
    })

    expect(read.isValid).toBe(true)
    expect([6, 7].map((id) => read.answers.get(id)?.blanks)).toEqual([
      ["3", ""],
      ["3", ""],
    ])
    expect([8, 9].map((id) => read.answers.get(id))).toEqual([null, null])
    // Une forme illisible n'est pas une question vide.
    expect(read.answers.get(10)?.isValid).toBe(false)
  })
})

// hors-connexion, Lot 0 (ADR §4.5, menaces R1, R2, R5)
describe("copie hors ligne", () => {
  const UUID = "3f2b8a1e-5c4d-4e6f-9a7b-1c2d3e4f5a6b"
  const offline = (fields: Record<string, unknown> = {}): OfflineCopyInput =>
    new OfflineCopyInput({
      clientCopyId: UUID,
      exercisePublicId: "ex123",
      packToken: "tok",
      startedAt: "2026-11-12T10:00:00.000Z",
      submittedAt: "2026-11-12T10:20:00Z",
      answers: { "1": { answer_ids: ["3"] } },
      ...fields,
    })

  test("une charge complète est valide et lit ses heures", () => {
    expect(offline()).toMatchObject({
      isValid: true,
      clientCopyId: UUID,
      startedAt: new Date("2026-11-12T10:00:00Z"),
      submittedAt: new Date("2026-11-12T10:20:00Z"),
    })
  })

  test.each<[string, Record<string, unknown>]>([
    ["identifiant qui n'est pas un UUID", { clientCopyId: "pas-un-uuid" }],
    ["UUID qui n'est pas en version 4", { clientCopyId: "3f2b8a1e-5c4d-1e6f-9a7b-1c2d3e4f5a6b" }],
    ["identifiant absent", { clientCopyId: null }],
    ["heure de début illisible", { startedAt: "hier" }],
    ["heure de début qui n'est pas un texte", { startedAt: 12 }],
    ["heure de fin absente", { submittedAt: null }],
    ["exercice vide", { exercisePublicId: "" }],
    ["exercice qui n'est pas un texte", { exercisePublicId: 42 }],
    ["jeton absent", { packToken: null }],
    ["réponses illisibles", { answers: "x" }],
    ["trop de réponses", { answers: Object.fromEntries(range(1, 101).map((id) => [String(id), { response_text: "a" }])) }],
  ])("refusée : %s", (_name, fields) => {
    expect(offline(fields).isValid).toBe(false)
  })

  test("une note envoyée est ignorée : elle n'entre jamais dans la copie", () => {
    const copy = offline({ score: 100, provisionalPercent: 100, status: "synced" })

    expect(copy.isValid).toBe(true)
    for (const key of ["score", "provisionalPercent", "status"]) expect(key in copy).toBe(false)
  })

  test("elle se relie à une session comme une copie en ligne", () => {
    const copy = offline().toCopyInput({ sessionPublicId: "sess1" })

    expect(copy).toBeInstanceOf(CopyInput)
    expect(copy.sessionPublicId).toBe("sess1")
    expect(copy.answers.get(1)?.answerIds).toEqual([3])
  })
})

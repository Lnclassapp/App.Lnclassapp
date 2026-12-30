import { describe, expect, it, test } from "vitest"
import { Access } from "../../../src/billing/entities/access.ts"
import type { StudentAccessPort } from "../../../src/billing/ports/student-access-port.ts"
import { LevelAudience } from "../../../src/catalog/entities/level-audience.ts"
import { NotionPractice } from "../../../src/catalog/entities/notion-practice.ts"
import { ReadOwnLevelPolicy } from "../../../src/catalog/policies/read-own-level-policy.ts"
import { ReadPublishedPolicy } from "../../../src/catalog/policies/read-published-policy.ts"
import type { PracticeNotion } from "../../../src/catalog/ports/essential-repository-port.ts"
import { CheckPractice } from "../../../src/catalog/use-cases/check-practice.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import type { ContentStatus } from "../../../src/shared/content-status.ts"
import { student, team } from "../../school/fakes.ts"
import { codeOf, FakeNotions, first, NOW, okValue, outcome } from "../fakes.ts"
import {
  choiceQuestion,
  EXPLANATION,
  fillBlankQuestion,
  matchingQuestion,
  numericQuestion,
  orderingQuestion,
  practice,
  type Question,
  selectQuestion,
  twoBlankNumericQuestion,
  writtenQuestion,
} from "../lesson-documents.ts"

const FREE: StudentAccessPort = { call: async () => new Access({ status: "free", daysLeft: 7, subscribedUntil: null }) }
const BLOCKED: StudentAccessPort = { call: async () => new Access({ status: "blocked", daysLeft: 0, subscribedUntil: null }) }

const checkWith = (notions: FakeNotions, access = FREE) =>
  new CheckPractice({
    notions,
    access,
    policy: new ReadPublishedPolicy(),
    levelPolicy: new ReadOwnLevelPolicy(),
    clock: fixedClock(NOW),
  })

const audienceOf = (levelId: number) => new LevelAudience({ pairs: [[levelId, null]] })
const parse = (questions: readonly Question[]): NotionPractice => {
  const parsed = NotionPractice.fromRaw(practice(...questions))
  if (parsed === null) throw new Error("entraînement illisible")
  return parsed
}

/** Une notion du niveau 3 et de quoi la juger ; index : l'indice d'affichage d'une proposition, celui que la fiche poste. */
function build(
  questions: readonly Question[],
  { status = "published", courseStatus = "published" }: Partial<Record<"status" | "courseStatus", ContentStatus>> = {},
) {
  const parsed = parse(questions)
  const notion: PracticeNotion = {
    ...{ slug: "simplifier", name: "Simplifier", status, courseStatus, levelId: 3, seriesId: null, practice: parsed },
    isReadableChainPublished: status === "published" && courseStatus === "published",
  }
  const notions = new FakeNotions(notion)
  const check = (responses: unknown, changes: Partial<Parameters<CheckPractice["call"]>[0]> = {}) =>
    checkWith(notions).call({
      ...{ actor: student(), audience: audienceOf(3), courseSlug: "racines", notionSlug: "simplifier", digest: parsed.digest },
      responses,
      ...changes,
    })
  const firstQuestion = first(parsed.questions)
  return {
    notions,
    check,
    question: firstQuestion,
    index: (id: number) => String(CheckPractice.displayIds(parsed.digest, firstQuestion).indexOf(id)),
    verdicts: async (response: unknown) => first(okValue(await check(response === undefined ? {} : { "0": response })).questions).verdicts,
  }
}

const blanks = (...texts: string[]) => ({ blanks: Object.fromEntries(texts.map((text, index) => [String(index), text])) })

describe("CheckPractice", () => {
  test("élève bloqué : locked subscription_required, avant de lire la notion", async () => {
    const notions = new FakeNotions(null)
    const result = await checkWith(notions, BLOCKED).call({
      ...{ actor: student(), audience: audienceOf(3), courseSlug: "racines", notionSlug: "simplifier", digest: "x", responses: {} },
    })

    expect(outcome(result)).toEqual(["locked", { base: ["subscription_required"] }])
    expect(notions.asked).toBeNull()
  })

  it.each([
    ["juste, unité comprise", blanks("4,8 cm"), "correct"],
    ["autre valeur", blanks("5"), "wrong"],
    ["pas un nombre", blanks("abc"), "wrong"],
    ["des espaces", blanks("  "), "blank"],
    ["rien", undefined, "blank"],
  ])("chiffré à une case : %s", async (_, response, verdict) => {
    expect(await build([numericQuestion()]).verdicts(response)).toEqual([verdict])
  })

  it.each([
    ["  HYPOTÉNUSE ", "correct"],
    ["cathète", "wrong"],
  ])("texte à trous, casse et accents ignorés : %j", async (text, verdict) => {
    expect(await build([fillBlankQuestion()]).verdicts(blanks(text))).toEqual([verdict])
  })

  test("choix unique : jugé sur l'indice d'affichage posté, jamais sur l'identifiant", async () => {
    const { verdicts, index } = build([choiceQuestion()])

    expect(await verdicts({ ids: [index(0)] })).toEqual(["correct"])
    expect(await verdicts({ ids: [index(1)] })).toEqual(["wrong"])
    expect(await verdicts({ ids: ["99"] })).toEqual(["wrong"])
    expect(await verdicts({ ids: [] })).toEqual(["blank"])
  })

  test("remettre dans l'ordre : juste dans le bon ordre, à compléter si un rang est vide", async () => {
    const { verdicts, index, question } = build([orderingQuestion()])
    const good = question.idsByPosition.map(index)

    expect(await verdicts({ order: good })).toEqual(["correct"])
    expect(await verdicts({ order: good.toReversed() })).toEqual(["wrong"])
    expect(await verdicts({ order: ["0", "0", "0"] })).toEqual(["wrong"])
    expect(await verdicts({ order: [good[0], "", good[2]] })).toEqual(["blank"])
  })

  test("relier : chaque élément de gauche relié au sien", async () => {
    const { verdicts, index, question } = build([matchingQuestion()])
    const good = question.idsByPosition.map(index)

    expect(await verdicts({ order: good })).toEqual(["correct"])
    expect(await verdicts({ order: [...good.slice(1), ...good.slice(0, 1)] })).toEqual(["wrong"])
  })

  test("réponse rédigée : pas de verdict mais un corrigé", async () => {
    const { questions } = okValue(await build([writtenQuestion()]).check({ "0": { text: "Parce que..." } }))

    expect(first(questions)).toMatchObject({ verdicts: [], explanation: EXPLANATION })
  })

  test("le corrigé donne la bonne réponse de chaque case et l'explication", async () => {
    const { questions } = okValue(await build([numericQuestion(), choiceQuestion()]).check({}))

    expect(questions.map(({ number, expected }) => [number, expected])).toEqual([
      [1, ["4,8 cm"]],
      [2, ["7"]],
    ])
  })

  it.each([
    ["all_correct", { "0": blanks("4,8"), "1": blanks("hypoténuse") }],
    ["some_wrong", { "0": blanks("4,8"), "1": blanks("x") }],
    ["incomplete", { "0": blanks("4,8") }],
    ["some_wrong", { "0": blanks("1"), "1": blanks("") }],
  ])("bilan %s", async (status, responses) => {
    expect(okValue(await build([numericQuestion(), fillBlankQuestion()]).check(responses)).status).toBe(status)
  })

  test("CA-7 : une empreinte qui n'est plus celle de la notion est un conflit, rien n'est jugé", async () => {
    const result = await build([numericQuestion()]).check({ "0": blanks("4,8") }, { digest: "0000000000000000" })

    expect(outcome(result)).toEqual(["conflict", { base: ["changed"] }])
  })

  test("notion introuvable, brouillon pour un élève ou leçon non publiée : not_found, sans rien révéler", async () => {
    const missing = checkWith(new FakeNotions(null)).call({
      ...{ actor: student(), audience: audienceOf(3), courseSlug: "x", notionSlug: "y", digest: "a", responses: {} },
    })

    expect(outcome(await build([numericQuestion()], { status: "draft" }).check({}))).toEqual(["not_found", {}])
    expect(outcome(await build([numericQuestion()], { courseStatus: "draft" }).check({}))).toEqual(["not_found", {}])
    expect(outcome(await missing)).toEqual(["not_found", {}])
  })

  test("élève d'un autre niveau : not_found", async () => {
    expect(codeOf(await build([numericQuestion()]).check({}, { audience: audienceOf(99) }))).toBe("not_found")
  })

  test("l'équipe lit aussi les brouillons", async () => {
    const { check, notions } = build([numericQuestion()], { status: "draft", courseStatus: "draft" })

    expect(codeOf(await check({}, { actor: team(), audience: null }))).toBe("ok")
    expect(notions.asked).toEqual(["racines", "simplifier", ["draft", "published"]])
  })

  test("plusieurs cases : un verdict par case", async () => {
    const { verdicts, check } = build([twoBlankNumericQuestion()])

    expect(await verdicts(blanks("4,8 cm", "5"))).toEqual(["correct", "wrong"])
    expect(await verdicts(blanks("4,8", ""))).toEqual(["correct", "blank"])
    expect(okValue(await check({ "0": blanks("4,8", "5") })).status).toBe("some_wrong")
    expect(first(okValue(await check({})).questions).expected).toEqual(["4,8 cm", "3 cm"])
  })

  it.each(["", "abc", "99", "-1", " "])("liste, saisie %j : case à compléter, jamais une exception", async (value) => {
    expect(await build([selectQuestion(1)]).verdicts(blanks(value))).toEqual(["blank"])
    expect(await build([selectQuestion(2)]).verdicts(blanks(value, value))).toEqual(["blank", "blank"])
  })

  test("liste à une case : juste ou fausse selon la proposition choisie", async () => {
    const { verdicts, index } = build([selectQuestion()])

    expect(await verdicts(blanks(index(0)))).toEqual(["correct"])
    expect(await verdicts(blanks(index(1)))).toEqual(["wrong"])
    expect(await verdicts({ blanks: "x" })).toEqual(["blank"])
  })

  test("listes à plusieurs cases : un verdict par case, une case vide est à compléter", async () => {
    const { verdicts, index } = build([selectQuestion(2)])

    expect(await verdicts(blanks(index(0), index(2)))).toEqual(["correct", "correct"])
    expect(await verdicts(blanks(index(0), index(3)))).toEqual(["correct", "wrong"])
    expect(await verdicts(blanks(index(1), ""))).toEqual(["wrong", "blank"])
  })

  test("saisie, choix ou ordre illisibles : jugés sans exception", async () => {
    expect(first(okValue(await build([numericQuestion()]).check(null)).questions).verdicts).toEqual(["blank"])
    expect(await build([choiceQuestion()]).verdicts({ ids: ["abc"] })).toEqual(["wrong"])
    expect(await build([orderingQuestion()]).verdicts({ order: ["a", "b", "c"] })).toEqual(["wrong"])
  })

  test("une bonne réponse écrite is_correct est reconnue comme correct", async () => {
    const answers = [
      { content: "7", is_correct: true },
      { content: "8", is_correct: false },
    ]
    const { verdicts, index, question } = build([{ ...choiceQuestion(), answers }])

    expect(question.answers.map(({ correct }) => correct)).toEqual([true, false])
    expect(await verdicts({ ids: [index(0)] })).toEqual(["correct"])
  })
})

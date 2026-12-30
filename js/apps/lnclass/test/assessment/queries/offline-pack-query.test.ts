import { inRollback } from "@lnclass/db/testing"
import { AnswerShuffle } from "@lnclass/domain/assessment/entities/answer-shuffle"
import { describe, expect, it } from "vitest"
import { OfflinePackQuery } from "#server/infrastructure/assessment/queries/offline-pack-query.ts"
import { database, exerciseWith, image, kindQuestion, pairs, queriesOf, update } from "./support.ts"

database()
const query = new OfflinePackQuery()

async function setup() {
  const exercise = await exerciseWith({}, 1)
  const [choice] = exercise.questions
  if (!choice) throw new Error("une question attendue")
  await update("questions", choice.id, { explanation: "Parce que.", points: 2 })
  await kindQuestion(exercise.id, "numeric", ["4.8"], { numeric_tolerance: 0.5, content: "Mesure ?", unit: "cm" })
  const ordering = await kindQuestion(exercise.id, "ordering", ["Un", "Deux", "Trois"], { content: "Ordonne" })
  const pack = async () => {
    const read = await query.call({ publicId: exercise.public_id })
    if (read === null) throw new Error("paquet absent")
    return read
  }
  const sheet = async () => {
    const read = await query.sheet({ publicId: exercise.public_id })
    if (read === null) throw new Error("feuille absente")
    return read
  }
  return { exercise, choice, ordering, pack, sheet }
}

describe("OfflinePackQuery", () => {
  it(
    "le paquet porte les bonnes réponses, explications, points, unité et marge, sans identifiant de proposition",
    inRollback(async () => {
      const { exercise, choice, pack } = await setup()
      const read = await pack()

      expect(read).toMatchObject({ exerciseId: exercise.id, exercisePublicId: exercise.public_id, title: exercise.title })
      expect(read.questions).toHaveLength(3)
      const [first, numeric] = read.questions
      expect(first).toEqual({
        id: choice.id,
        kind: "choice",
        question_type: "single_choice",
        content: "<p>Question 1</p>",
        explanation: "Parce que.",
        points: "2.0",
        unit: null,
        numeric_tolerance: null,
        answers: [1, 2, 3, 4].map((position) => ({
          position,
          content: `Proposition ${position}`,
          match_content: null,
          correct: position === 1,
          blank: 0,
        })),
        display: expect.any(Array),
      })
      expect(numeric).toMatchObject({ unit: "cm", numeric_tolerance: "0.5", answers: [{ content: "4.8" }] })
      expect(numeric).not.toHaveProperty("display")
    }),
  )

  it(
    "display : les rangs du mélange de l'exercice, jamais la solution d'un ordre",
    inRollback(async () => {
      const { exercise, choice, ordering, pack } = await setup()
      const [first, , third] = (await pack()).questions
      const ids = choice.answers.map((answer) => answer.id)

      expect(first?.display).toEqual(AnswerShuffle.for({ sessionId: exercise.id, questionId: choice.id, ids }).map((id) => ids.indexOf(id)))
      expect(third?.id).toBe(ordering.id)
      expect(third?.display?.toSorted()).toEqual([0, 1, 2])
      expect(third?.display).not.toEqual([0, 1, 2])
    }),
  )

  it(
    "l'empreinte : 16 hexadécimaux, stable, changée avec une question",
    inRollback(async () => {
      const { choice, pack } = await setup()
      const { digest } = await pack()
      expect(digest).toMatch(/^[0-9a-f]{16}$/)
      expect((await pack()).digest).toBe(digest)

      await update("questions", choice.id, { content: "Autre énoncé" })
      expect((await pack()).digest).not.toBe(digest)
    }),
  )

  it("l'empreinte est celle de Ruby et ne dépend pas de l'ordre des clés", () => {
    expect(OfflinePackQuery.digest([{ b: 1, a: [{ d: 1, c: 2 }] }])).toBe(OfflinePackQuery.digest([{ a: [{ c: 2, d: 1 }], b: 1 }]))
    const answer = { position: 1, content: "Oui", match_content: null, correct: true, blank: 0 }
    const question = { id: 7, kind: "choice", question_type: "single_choice", content: "<p>Été & hiver</p>", explanation: null }
    // Calculée en Ruby sur les mêmes valeurs.
    expect(
      OfflinePackQuery.digest([{ ...question, points: "2.0", unit: null, numeric_tolerance: null, answers: [answer], display: [0] }]),
    ).toBe("9a95a4ba9cd6ccdb")
  })

  it(
    "la feuille ne porte ni bonne réponse, ni explication, ni session, ni identifiant de proposition",
    inRollback(async () => {
      const { sheet } = await setup()
      const { result, statements } = await queriesOf(sheet)

      expect(statements.length).toBeLessThanOrEqual(4)
      expect(result).toMatchObject({ sessionPublicId: null, studentId: null, status: null, isStarted: false, questionCount: 3 })
      const serialized = JSON.stringify(result.questions)
      for (const secret of ["Parce que.", "4.8", 'correct":']) expect(serialized).not.toContain(secret)
      expect(result.questions[0]?.answers.map((answer) => answer.index)).toEqual([0, 1, 2, 3])
      expect(result.questions.flatMap((question) => question.answers).every((answer) => answer.id === null)).toBe(true)
    }),
  )

  it(
    "la feuille montre, par type, les éléments dans l'ordre d'affichage du paquet",
    inRollback(async () => {
      const { exercise, choice, ordering, pack, sheet } = await setup()
      const matching = await kindQuestion(exercise.id, "matching", pairs(["G1", "D1"], ["G2", "D2"], ["G3", "D3"]))
      const select = await kindQuestion(exercise.id, "select", ["bleu", { content: "vert", correct: false }])
      const written = await kindQuestion(exercise.id, "written", [], { explanation: "Corrigé", starter: "Je pense que" })
      const fill = await kindQuestion(exercise.id, "fill_blank", ["Abidjan"])
      const { public_id: publicId } = await image(fill.id, "Carte")

      const packed = new Map((await pack()).questions.map((question) => [question.id, question]))
      const shown = new Map((await sheet()).questions.map((question) => [question.id, question]))
      const inOrder = (id: number, side: "content" | "match_content" = "content") =>
        packed.get(id)?.display?.map((rank) => packed.get(id)?.answers[rank]?.[side])

      expect(shown.get(choice.id)?.answers.map((answer) => answer.content)).toEqual(inOrder(choice.id))
      expect(shown.get(select.id)?.answers.map((answer) => answer.content)).toEqual(inOrder(select.id))
      expect(shown.get(ordering.id)?.items.map((item) => item.content)).toEqual(inOrder(ordering.id))
      expect(shown.get(matching.id)?.prompts).toEqual(["G1", "G2", "G3"])
      expect(shown.get(matching.id)?.items.map((item) => item.content)).toEqual(inOrder(matching.id, "match_content"))
      expect(shown.get(matching.id)?.items.map((item) => item.index)).toEqual([0, 1, 2])
      expect(shown.get(written.id)?.starter).toBe("Je pense que")
      expect(shown.get(fill.id)?.image).toEqual({ publicId, alt: "Carte", width: 64, height: 48 })
      expect(packed.get(written.id)).not.toHaveProperty("display")
    }),
  )

  it(
    "un exercice absent rend null",
    inRollback(async () => {
      expect([await query.call({ publicId: "absent" }), await query.sheet({ publicId: "absent" })]).toEqual([null, null])
    }),
  )
})

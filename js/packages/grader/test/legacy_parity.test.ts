// Tant que les deux correcteurs vivent, ils rendent la même chose, réponses absurdes comprises. À retirer avec Rails.
import { describe, expect, test } from "vitest"
import { gradeCopy, normalize, type Question } from "../src/index.ts"
import { legacy } from "./legacy.ts"
import { seeded } from "./random.ts"
import { KINDS, malformedResponse, sampleQuestion, sampleResponse } from "./samples.ts"
import { table } from "./table.ts"

const RUNS = 4000

function outcome(grade: typeof gradeCopy, questions: readonly Question[], responses: Record<string, unknown>): unknown {
  try {
    return grade(questions, responses)
  } catch (error) {
    return { thrown: error instanceof Error ? error.name : error }
  }
}

describe.each(KINDS)("%s", (kind) => {
  test.each([
    ["réponses d'élève", sampleResponse],
    ["réponses absurdes", malformedResponse],
  ])(`${RUNS} %s`, (_name, respond) => {
    let right = 0
    let wellFormed = 0
    for (let seed = 1; seed <= RUNS; seed += 1) {
      const random = seeded(seed)
      const questions = Array.from({ length: 1 + random.below(3) }, (_, index) => ({ ...sampleQuestion(random, kind), id: index }))
      const responses = Object.fromEntries(questions.map((question) => [question.id, respond(random, question)]))
      const mine = outcome(gradeCopy, questions, responses)
      expect(mine, `graine ${seed}`).toEqual(outcome(legacy.gradeCopy, questions, responses))
      for (const result of (mine as ReturnType<typeof gradeCopy>).results ?? []) {
        right += Number(result.correct)
        wellFormed += Number(result.well_formed === true)
      }
    }
    // Un tirage qui ne produirait que des réponses refusées ne prouverait rien.
    if (respond === sampleResponse && kind !== "notebook") expect(wellFormed).toBeGreaterThan(RUNS / 10)
    if (respond === sampleResponse && !["notebook", "written"].includes(kind)) expect(right).toBeGreaterThan(RUNS / 50)
  })
})

test("la table partagée, réponses croisées entre toutes les questions", () => {
  for (const { question } of table.questions) {
    for (const { response } of table.questions) {
      const responses = { [question.id]: response }
      expect(gradeCopy([question], responses)).toEqual(legacy.gradeCopy([question], responses))
    }
  }
})

test("normalize, sur chaque caractère Unicode", () => {
  const different: string[] = []
  for (let code = 0; code <= 0x10ffff; code += 1) {
    const text = `a${String.fromCodePoint(code)}b`
    if (normalize(text) !== legacy.normalize(text)) different.push(code.toString(16))
  }
  expect(different).toEqual([])
})

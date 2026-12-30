import { describe, expect, test } from "vitest"
import { ReadSessionPolicy } from "../../../src/assessment/policies/read-session-policy.ts"
import { RevealAnswersPolicy } from "../../../src/assessment/policies/reveal-answers-policy.ts"
import { RevealCorrectionPolicy } from "../../../src/assessment/policies/reveal-correction-policy.ts"
import { StartSessionPolicy } from "../../../src/assessment/policies/start-session-policy.ts"
import { SubmitAttemptPolicy } from "../../../src/assessment/policies/submit-attempt-policy.ts"
import { Actor } from "../../../src/identity/entities/actor.ts"
import type { Result } from "../../../src/shared/result.ts"

const actorOf = (role: string | null, userId = 1): Actor | null => (role === null ? null : new Actor({ userId, role }))
const codeOf = (result: Result): string => (result.ok ? "ok" : result.code)

describe("lire une session", () => {
  test.each<[string, string | null, number, boolean, string]>([
    ["l'élève propriétaire", "student", 1, false, "ok"],
    ["l'enseignant de l'élève", "teacher", 5, true, "ok"],
    ["l'équipe", "team", 9, false, "ok"],
    ["un autre élève", "student", 2, false, "forbidden"],
    ["un enseignant étranger", "teacher", 5, false, "forbidden"],
    ["la direction", "school_admin", 1, false, "forbidden"],
    ["la direction, même dite enseignante", "school_admin", 1, true, "forbidden"],
    ["l'anonyme", null, 1, false, "forbidden"],
  ])("%s", (_name, role, userId, teachesStudent, code) => {
    expect(codeOf(new ReadSessionPolicy().call({ actor: actorOf(role, userId), session: { studentId: 1 }, teachesStudent }))).toBe(code)
  })

  test("sans précision, l'enseignant n'enseigne pas à l'élève", () => {
    expect(codeOf(new ReadSessionPolicy().call({ actor: actorOf("teacher", 5), session: { studentId: 1 } }))).toBe("forbidden")
  })
})

describe("montrer les bonnes réponses", () => {
  test.each<[string, string | null, boolean, string]>([
    ["l'enseignant, tout exercice lisible", "teacher", true, "ok"],
    ["l'enseignant, un brouillon : sans en confirmer l'existence", "teacher", false, "not_found"],
    ["l'équipe, même un brouillon", "team", false, "ok"],
    ["l'élève, jamais", "student", true, "forbidden"],
    ["la direction, jamais", "school_admin", true, "forbidden"],
    ["le visiteur, jamais", null, true, "forbidden"],
  ])("%s", (_name, role, isReadableChainPublished, code) => {
    expect(codeOf(new RevealAnswersPolicy().call({ actor: actorOf(role), exercise: { isReadableChainPublished } }))).toBe(code)
  })
})

// CA-07 (ADR-0115 §4)
describe("montrer la correction d'une copie", () => {
  type Copy = { status?: string; author?: number; readable?: boolean; sessionExercise?: number }
  test.each<[string, string | null, Copy, string]>([
    ["l'élève auteur d'une copie vérifiée", "student", {}, "ok"],
    ["une copie en cours", "student", { status: "started" }, "forbidden"],
    ["une copie abandonnée", "student", { status: "abandoned" }, "forbidden"],
    ["un autre élève", "student", { author: 2 }, "forbidden"],
    ["l'élève, même si l'exercice est archivé", "student", { readable: false }, "ok"],
    ["l'équipe, même un brouillon", "team", { readable: false }, "ok"],
    ["l'enseignant, un exercice lisible", "teacher", {}, "ok"],
    ["l'enseignant, un brouillon", "teacher", { readable: false }, "not_found"],
    ["la copie d'un autre exercice, élève", "student", { sessionExercise: 11 }, "forbidden"],
    ["la copie d'un autre exercice, enseignant", "teacher", { sessionExercise: 11 }, "forbidden"],
    ["la copie d'un autre exercice, équipe", "team", { sessionExercise: 11 }, "forbidden"],
    ["la direction", "school_admin", {}, "forbidden"],
    ["le visiteur", null, {}, "forbidden"],
  ])("%s", (_name, role, { status = "completed", author = 1, readable = true, sessionExercise = 10 }, code) => {
    const session = { exerciseId: sessionExercise, studentId: author, isCompleted: status === "completed" }
    const exercise = { id: 10, isReadableChainPublished: readable }
    expect(codeOf(new RevealCorrectionPolicy().call({ actor: actorOf(role), exercise, session }))).toBe(code)
  })
})

describe("démarrer une session", () => {
  const call = (role: string | null, isReadableChainPublished = true): Result =>
    new StartSessionPolicy().call({ actor: actorOf(role), exercise: { isReadableChainPublished } })

  test("un élève, un exercice publié, sans assignation", () => {
    expect(call("student").ok).toBe(true)
  })

  test("un exercice ou un parent non publié est refusé, avec sa raison", () => {
    expect(call("student", false)).toMatchObject({ ok: false, errors: { base: ["not_published"] } })
  })

  test("réservé aux élèves", () => {
    expect(["teacher", "school_admin", "team", null].map((role) => codeOf(call(role)))).toEqual(Array(4).fill("forbidden"))
  })
})

describe("répondre dans une session", () => {
  const call = (role: string | null = "student", userId = 1, isStarted = true): Result =>
    new SubmitAttemptPolicy().call({ actor: actorOf(role, userId), session: { studentId: 1, isStarted } })

  test("l'élève propriétaire, dans une session ouverte", () => {
    expect(call().ok).toBe(true)
  })

  test("une session close refuse, avec sa raison", () => {
    expect(call("student", 1, false)).toMatchObject({ ok: false, errors: { base: ["session_closed"] } })
  })

  test("un autre élève, un autre rôle et l'anonyme sont refusés", () => {
    expect([call("student", 2), call("team"), call(null)].map(codeOf)).toEqual(Array(3).fill("forbidden"))
  })
})

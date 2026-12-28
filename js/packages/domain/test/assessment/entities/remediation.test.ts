import { describe, expect, test } from "vitest"
import { ClassRemediation } from "../../../src/assessment/entities/class-remediation.ts"
import { GapDecision } from "../../../src/assessment/entities/gap-decision.ts"
import { GapOutcome } from "../../../src/assessment/entities/gap-outcome.ts"
import { Grading } from "../../../src/assessment/entities/grading.ts"
import { KnowledgeGap } from "../../../src/assessment/entities/knowledge-gap.ts"
import { type RemediationCandidate, RemediationPick } from "../../../src/assessment/entities/remediation-pick.ts"

const evaluation = (id: number): RemediationCandidate => ({ id, exerciseType: "evaluation" })
const fixation = (id: number): RemediationCandidate => ({ id, exerciseType: "fixation" })

test("lacune en attente tant qu'elle n'est pas résolue", () => {
  const fields = { id: 1, studentId: 2, essentialId: 3, failedSessionsCount: 1 }

  expect(KnowledgeGap.STATUSES).toEqual(["pending", "remediated", "self_corrected"])
  expect(KnowledgeGap.STATUSES.map((status) => new KnowledgeGap({ ...fields, status }).isPending)).toEqual([true, false, false])
})

// ADR-0101 §4.2
describe("exercice proposé pour lever une lacune", () => {
  test.each<[string, number | null, RemediationCandidate[], number | undefined]>([
    ["une fixation autre que l'exercice raté passe devant une évaluation", 1, [evaluation(1), evaluation(2), fixation(3)], 3],
    ["sans fixation, le premier autre par position", 1, [evaluation(1), evaluation(2), evaluation(4)], 2],
    ["le premier autre, même avant l'exercice raté", 2, [evaluation(1), evaluation(2)], 1],
    ["une fixation ratée est écartée", 1, [fixation(1), evaluation(2)], 2],
    ["une fixation ratée laisse place à une autre", 1, [fixation(1), evaluation(2), fixation(3)], 3],
    ["l'exercice raté seul est proposé de nouveau", 1, [evaluation(1)], 1],
    ["exercice raté inconnu : la fixation", 9, [evaluation(1), fixation(2)], 2],
    ["exercice raté absent : le premier", null, [evaluation(1), evaluation(2)], 1],
    ["aucun exercice", 1, [], undefined],
  ])("%s", (_name, sourceExerciseId, exercises, id) => {
    expect(RemediationPick.call({ exercises, sourceExerciseId })?.id).toBe(id)
  })
})

// ux-compte-enseignant, Lot C (ADR-0101 §4.2, décision du porteur du 2026-12-05)
describe("remédiation à faire en classe", () => {
  test.each<[string, (number | null)[], number[]]>([
    ["les deux moins réussies, la pire d'abord", [90, 80, 50, 40], [4, 3]],
    ["à égalité, l'ordre des questions", [20, 20, 90], [1, 2]],
    ["ni sans réponse ni réussie par tous", [null, 60, 100], [2]],
    ["toutes réussies", [100, 100], []],
    ["aucune réponse", [null, null], []],
    ["aucune question", [], []],
  ])("questions visées : %s", (_name, rates, targets) => {
    expect(ClassRemediation.targets({ rates })).toEqual(targets)
  })

  test("une fixation de la même fiche, jamais l'exercice du devoir, même seul", () => {
    const pick = (...exercises: RemediationCandidate[]) => ClassRemediation.pick({ exercises, assignedExerciseId: 1 })

    expect(pick(fixation(1), evaluation(2), fixation(3))?.id).toBe(3)
    expect(pick(fixation(1))).toBeNull()
    expect(pick()).toBeNull()
  })
})

// ADR-0101 §4.3 : une lacune levée par une autre session ne dit rien de ce résultat.
describe("ce que la session a fait de sa lacune", () => {
  const gap = (status = "pending", sourceSessionId = 1, resolvedBySessionId: number | null = null) => ({
    id: 7,
    status,
    sourceSessionId,
    resolvedBySessionId,
  })
  test.each<[string, ReturnType<typeof gap> | null, string, number | null, string | null]>([
    ["aucune lacune", null, "standard", null, null],
    ["aucune lacune, en remédiation", null, "remediation", 7, null],
    ["ouverte par la session", gap("pending", 10), "standard", null, "opened"],
    ["levée par la remédiation", gap("remediated", 1, 10), "remediation", 7, "lifted"],
    ["levée d'elle-même", gap("self_corrected", 1, 10), "standard", null, "lifted"],
    ["toujours en attente", gap(), "remediation", 7, "still_pending"],
    ["levée par une autre session", gap("remediated", 1, 11), "remediation", 7, null],
    ["une autre lacune que celle visée", gap(), "remediation", 8, null],
    ["une session standard", gap(), "standard", 7, null],
  ])("%s", (_name, linked, sessionKind, knowledgeGapId, outcome) => {
    expect(GapOutcome.call({ sessionId: 10, sessionKind, knowledgeGapId, gap: linked })).toBe(outcome)
  })
})

// Décision du porteur (2026-11-09) : la note affichée décide ; 77 % s'affiche 15/20 et ouvre, 78 % s'affiche 16/20 et lève.
describe("décision sur la lacune", () => {
  const pending = {}
  const decide = (scorePercent: number, pendingGap: object | null, sessionKind = "standard", treated = true) =>
    GapDecision.call({ scorePercent, pendingGap, sessionKind, treated })

  test("copie vide : aucune médaille, n'ouvre rien et ne compte rien", () => {
    expect(decide(0, null, "standard", false)).toBe("none")
    expect(decide(0, pending, "remediation", false)).toBe("none")
    expect(decide(100, pending, "standard", false)).toBe("none")
  })

  test("la note affichée décide, à la borne de l'Or", () => {
    expect([78, 77, 49, 47].map(Grading.gradeOn20)).toEqual([16, 15, 10, 9])
    expect([0, 47, 48, 49, 60, 74, 77].map((score) => decide(score, null))).toEqual(Array(7).fill("open"))
    expect([0, 47, 48, 49, 60, 74, 77].map((score) => decide(score, pending, "remediation"))).toEqual(Array(7).fill("increment"))
    expect(decide(78, pending, "remediation")).toBe("remediated")
    expect(decide(78, pending)).toBe("self_corrected")
    expect(decide(80, null, "remediation")).toBe("none")
  })

  test("de 0 à 100 : Bronze et Argent ouvrent ou comptent un échec, Or et Diamant lèvent selon le type de session", () => {
    for (let score = 0; score <= 100; score++) {
      const isLow = ["bronze", "silver"].includes(Grading.badgeFor(score))
      expect([score, decide(score, null, "remediation"), decide(score, pending, "remediation"), decide(score, pending)]).toEqual(
        isLow ? [score, "open", "increment", "increment"] : [score, "none", "remediated", "self_corrected"],
      )
    }
  })
})

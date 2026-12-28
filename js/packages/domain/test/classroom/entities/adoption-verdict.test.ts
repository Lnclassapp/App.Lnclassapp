import { expect, test } from "vitest"
import { type AdoptionBottleneck, type AdoptionCounters, AdoptionVerdict } from "../../../src/classroom/entities/adoption-verdict.ts"

const HEALTHY: AdoptionCounters = {
  e1: 20,
  blocked: 0,
  e2: 20,
  e3: 20,
  e4: 20,
  emptyWithAssignment: 0,
  emptyWithoutAssignment: 0,
  crmSchoolsWithInteraction: 12,
  medianStudentsPerPopulatedClass: 12,
}

const CASES: readonly (readonly [title: string, expected: AdoptionBottleneck, changes: Partial<AdoptionCounters>])[] = [
  ["moins de 10 enseignants : goulot 1", "teachers", { e1: 9, blocked: 0, e2: 9, e3: 9, e4: 9 }],
  ["moins de 10 enseignants et moins de 10 écoles avec un échange : goulot 4", "awareness", { e1: 9, crmSchoolsWithInteraction: 9 }],
  ["10 enseignants pile ne sont pas un goulot 1", "none", { e1: 10, e2: 10, e3: 10, e4: 10 }],
  ["10 écoles avec un échange pile ne sont pas un goulot 4", "teachers", { e1: 9, crmSchoolsWithInteraction: 10 }],
  ["aucun enseignant : goulot 4 quand le CRM est vide", "awareness", { e1: 0, e2: 0, e3: 0, e4: 0, crmSchoolsWithInteraction: 0 }],
  ["30 % de bloqués : goulot 2a", "no_open_class", { blocked: 6, e2: 14, e3: 14, e4: 14 }],
  ["29 % de bloqués ne suffisent pas", "none", { e1: 100, blocked: 29, e2: 71, e3: 71, e4: 71 }],
  ["moins de la moitié des E2 cochent une classe : goulot 2a'", "no_class_ticked", { e3: 9, e4: 9 }],
  ["la moitié pile des E2 qui cochent n'est pas un goulot", "none", { e3: 10, e4: 10 }],
  [
    "moins de la moitié des E3 peuplés, sans devoir donné : goulot 2b",
    "code_not_shared",
    { e4: 9, emptyWithAssignment: 0, emptyWithoutAssignment: 11 },
  ],
  [
    "moins de la moitié des E3 peuplés, la majorité des vides ayant un devoir : goulot 3",
    "code_ignored",
    { e4: 9, emptyWithAssignment: 6, emptyWithoutAssignment: 5 },
  ],
  ["la moitié des vides avec devoir pile : goulot 2b", "code_not_shared", { e4: 9, emptyWithAssignment: 5, emptyWithoutAssignment: 5 }],
  ["la moitié pile des E3 peuplés n'est pas un goulot 2b ni 3", "none", { e3: 20, e4: 10, emptyWithoutAssignment: 10 }],
  ["2a' passe avant l'étape 4", "no_class_ticked", { e3: 9, e4: 1, emptyWithoutAssignment: 8 }],
  ["médiane sous 10 élèves : goulot 3", "code_ignored", { medianStudentsPerPopulatedClass: 9.5 }],
  ["médiane de 10 élèves pile : aucun goulot", "none", { medianStudentsPerPopulatedClass: 10 }],
  ["la médiane absente compte comme zéro", "code_ignored", { medianStudentsPerPopulatedClass: null }],
  ["le premier goulot atteint gagne", "no_open_class", { blocked: 10, e2: 10, e3: 1, e4: 0, medianStudentsPerPopulatedClass: 1 }],
]

test.each(CASES)("%s", (_title, expected, changes) => {
  expect(AdoptionVerdict.call({ ...HEALTHY, ...changes })).toBe(expected)
})

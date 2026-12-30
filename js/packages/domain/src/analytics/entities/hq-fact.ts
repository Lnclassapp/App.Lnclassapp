export type HqClassroom = {
  readonly id: string
  readonly name: string
  readonly school: { readonly id: string; readonly name: string; readonly drena: { readonly id: string; readonly name: string } }
}
export type HqTeacher = { readonly id: string; readonly name: string; readonly contact: string | null }

/**
 * Ce que Lnclass dit à l'application interne de l'équipe, et rien d'autre. Un élève n'y est jamais : ni nom, ni numéro, ni code,
 * ni identifiant. Les noms des champs sont ceux du contrat JSON.
 */
export type HqFactContent =
  | {
      readonly kind: "classroom_saved"
      readonly classroom: HqClassroom
      readonly active: boolean
      readonly students: number
      readonly teachers: readonly HqTeacher[]
    }
  | {
      readonly kind: "session_days_set"
      readonly classroom: HqClassroom
      readonly teacher: HqTeacher
      readonly weekdays: readonly number[]
    }
  | { readonly kind: "assignment_created"; readonly classroom: HqClassroom; readonly teacher: HqTeacher; readonly material: string }
  | { readonly kind: "exercise_completed"; readonly classroom: HqClassroom; readonly material: string }
  | { readonly kind: "teacher_erased"; readonly teacher: { readonly id: string } }
  | {
      readonly kind: "holidays_set"
      readonly holidays: readonly { readonly starts_on: string; readonly ends_on: string; readonly label: string }[]
    }

export type HqFact = { readonly id: string; readonly at: Date } & HqFactContent
export type HqBatch = { readonly complete_until: Date; readonly facts: readonly HqFact[] }

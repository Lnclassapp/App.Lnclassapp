/** assignmentsInWindow : devoirs donnés à la classe dans la fenêtre de l'accueil (AdoptionWindow). */
export type ClassroomFacts = {
  readonly publicId: string
  readonly name: string
  readonly levelSlug: string
  readonly studentsCount: number
  readonly teachersCount: number
  readonly assignmentsInWindow: number
}

export type DirectionAlertKind = "inactive" | "without_teacher" | "without_students" | "idle_classrooms"

/**
 * names : les premiers noms de classe, dans l'ordre reçu ; others : les classes de l'alerte qui ne sont pas nommées ;
 * lead : la première classe de l'alerte (là où le lien mène), null quand aucune classe n'est en cause.
 */
export type DirectionAlert = {
  readonly kind: DirectionAlertKind
  readonly names: readonly string[]
  readonly others: number
  readonly count: number
  readonly lead: ClassroomFacts | null
}

const NAMED = 3
/** L'établissement non actif se dit seul ; aucune classe n'y est nommée. */
const INACTIVE: DirectionAlert = { kind: "inactive", names: [], others: 0, count: 1, lead: null }

function named(kind: DirectionAlertKind, classrooms: readonly ClassroomFacts[]): DirectionAlert[] {
  const [lead] = classrooms
  if (!lead) return []
  const names = classrooms.slice(0, NAMED).map((classroom) => classroom.name)
  return [{ kind, names, others: classrooms.length - names.length, count: classrooms.length, lead }]
}

/** Les alertes de « À surveiller », dans l'ordre de la liste. */
export const DirectionAlerts = {
  NAMED,
  /** classrooms : triées comme les classes (niveau, puis nom). */
  call({ schoolActive, classrooms }: { schoolActive: boolean; classrooms: readonly ClassroomFacts[] }): DirectionAlert[] {
    return [
      ...(schoolActive ? [] : [INACTIVE]),
      ...named(
        "without_teacher",
        classrooms.filter((it) => it.teachersCount === 0),
      ),
      ...named(
        "without_students",
        classrooms.filter((it) => it.studentsCount === 0),
      ),
      ...named(
        "idle_classrooms",
        classrooms.filter((it) => it.studentsCount > 0 && it.assignmentsInWindow === 0),
      ),
    ]
  },
}

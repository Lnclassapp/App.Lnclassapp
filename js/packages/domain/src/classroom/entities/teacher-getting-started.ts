export type TeacherGettingStartedFacts = {
  /** Classes déclarées. */
  readonly classrooms: number
  /** Un class_link_shared de l'enseignant, tout canal. */
  readonly linkShared: boolean
  /** Élèves présents distincts de toutes ses classes. */
  readonly students: number
  /** Un premier devoir donné. */
  readonly firstAssignment: boolean
  /** 5 élèves distincts ont terminé un exercice dans une même classe. */
  readonly activeClass: boolean
  /** La classe où se partage le lien ; null sans classe. */
  readonly firstClassroomPublicId: string | null
}

const STEPS = ["classrooms", "share", "students", "assignment"] as const
const STUDENTS_GOAL = 5

/** progress : élèves inscrits, bornés à l'objectif (étape « students » seulement). */
export type TeacherGettingStartedStep = {
  readonly key: (typeof STEPS)[number]
  readonly done: boolean
  readonly progress: number | null
}

/** La liste de démarrage d'un nouvel enseignant, calculée des faits : aucun drapeau. */
export const TeacherGettingStarted = {
  STEPS,
  STUDENTS_GOAL,

  steps: (facts: TeacherGettingStartedFacts): readonly TeacherGettingStartedStep[] => [
    { key: "classrooms", done: facts.classrooms > 0, progress: null },
    { key: "share", done: facts.linkShared, progress: null },
    { key: "students", done: facts.students >= STUDENTS_GOAL, progress: Math.min(facts.students, STUDENTS_GOAL) },
    { key: "assignment", done: facts.firstAssignment, progress: null },
  ],

  doneCount: (facts: TeacherGettingStartedFacts): number => TeacherGettingStarted.steps(facts).filter((step) => step.done).length,

  /** Tant que l'enseignant n'a donné aucun devoir, quelles que soient les étapes 2 et 3. */
  isVisible: (facts: TeacherGettingStartedFacts): boolean => !facts.firstAssignment,
}

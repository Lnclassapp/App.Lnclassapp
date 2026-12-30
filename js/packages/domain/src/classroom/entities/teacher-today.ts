import { type CalendarDate, daysBetween } from "../../shared/calendar-date.ts"

const KINDS = ["chase", "remediate", "assign_next"] as const
/** Une classe sans devoir actif dont le dernier devoir date de 7 jours ou plus attend le prochain (7 jours aussi chez la direction). */
const ASSIGN_NEXT_AFTER_DAYS = 7
/** La question la moins réussie l'est à 50 % au plus, sur au moins 4 réponses. */
const REMEDIATE_MAX_RATE = 50
const REMEDIATE_MIN_ANSWERS = 4
/** Un devoir échu depuis plus de 14 jours n'est plus un geste du jour (même fenêtre que l'Historique). */
const WINDOW_DAYS = 14

export type TeacherTodayKind = (typeof KINDS)[number]

/** Un devoir échu que des élèves présents n'ont pas rendu (le plus ancien de la classe) ; un reminder_sent d'aujourd'hui l'écarte. */
export type TeacherTodayOverdue = {
  readonly assignmentPublicId: string
  readonly title: string
  readonly dueOn: CalendarDate
  readonly missing: number
  readonly remindedToday: boolean
}

/** Une question du devoir : réponses justes sur réponses, dans la meilleure session de chaque élève présent. */
export type TeacherTodayQuestion = { readonly number: number; readonly correct: number; readonly answered: number }

/** Le devoir échu le plus récent. */
export type TeacherTodayRemediation = {
  readonly assignmentPublicId: string
  readonly dueOn: CalendarDate
  readonly questions: readonly TeacherTodayQuestion[]
  /** Un exercice de remédiation publié existe. */
  readonly exercise: boolean
  /** L'enseignant a ouvert le suivi de ce devoir après son échéance (followup_viewed). */
  readonly viewedAfterDue: boolean
}

/** Ce que l'infrastructure lit d'une classe ; levelSlug et seriesSlug mènent au catalogue du niveau. */
export type TeacherTodayFacts = {
  readonly publicId: string
  readonly name: string
  readonly levelShort: string
  readonly levelSlug: string
  readonly seriesSlug: string | null
  readonly present: number
  readonly activeAssignments: number
  readonly lastAssignedOn: CalendarDate | null
  readonly overdue: TeacherTodayOverdue | null
  readonly remediation: TeacherTodayRemediation | null
}

export type TeacherTodayGesture = {
  readonly kind: TeacherTodayKind
  readonly classroomPublicId: string
  readonly classroomName: string
  readonly levelShort: string
  readonly levelSlug: string
  readonly seriesSlug: string | null
  /** Élèves à relancer (chase), élèves qui se trompent (remediate), jours depuis le dernier devoir (assign_next). */
  readonly count: number
  /** Le devoir visé (chase, remediate). */
  readonly assignmentPublicId: string | null
  readonly assignmentTitle: string | null
  readonly dueOn: CalendarDate | null
  /** La question à revoir (remediate). */
  readonly questionNumber: number | null
  readonly answered: number | null
}

/** « À faire aujourd'hui » de l'accueil enseignant : au plus un geste par classe, le plus urgent d'abord. */
export const TeacherToday = {
  KINDS,
  ASSIGN_NEXT_AFTER_DAYS,
  REMEDIATE_MAX_RATE,
  REMEDIATE_MIN_ANSWERS,
  WINDOW_DAYS,

  /** Un par classe au plus, trié par genre, puis par ampleur décroissante, puis dans l'ordre reçu. */
  gestures: ({ classrooms, today }: { classrooms: readonly TeacherTodayFacts[]; today: CalendarDate }): readonly TeacherTodayGesture[] =>
    classrooms
      // Le premier genre vrai ; une relance écartée (déjà faite, hors fenêtre) laisse sa place aux suivants.
      .flatMap((facts) => chase(facts, today) ?? remediate(facts, today) ?? assignNext(facts, today) ?? [])
      .sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || b.count - a.count),

  /** Taux de réussite en pourcentage ; null sans réponse. */
  rate: ({ correct, answered }: TeacherTodayQuestion): number | null => (answered === 0 ? null : Math.round((correct * 100) / answered)),
}

function chase(facts: TeacherTodayFacts, today: CalendarDate): TeacherTodayGesture | null {
  const { overdue } = facts
  if (overdue === null || overdue.remindedToday || overdue.missing <= 0 || isStale(overdue.dueOn, today)) return null

  return build("chase", facts, overdue.missing, {
    assignmentPublicId: overdue.assignmentPublicId,
    assignmentTitle: overdue.title,
    dueOn: overdue.dueOn,
  })
}

function remediate(facts: TeacherTodayFacts, today: CalendarDate): TeacherTodayGesture | null {
  const { remediation } = facts
  if (remediation === null || !remediation.exercise || remediation.viewedAfterDue || isStale(remediation.dueOn, today)) return null

  const rateOf = (question: TeacherTodayQuestion): number => TeacherToday.rate(question) ?? 101
  const weakest = remediation.questions.toSorted((a, b) => rateOf(a) - rateOf(b) || a.number - b.number)[0]
  if (weakest === undefined || rateOf(weakest) > REMEDIATE_MAX_RATE || weakest.answered < REMEDIATE_MIN_ANSWERS) return null

  return build("remediate", facts, weakest.answered - weakest.correct, {
    assignmentPublicId: remediation.assignmentPublicId,
    dueOn: remediation.dueOn,
    questionNumber: weakest.number,
    answered: weakest.answered,
  })
}

function assignNext(facts: TeacherTodayFacts, today: CalendarDate): TeacherTodayGesture | null {
  if (facts.present <= 0 || facts.activeAssignments !== 0 || facts.lastAssignedOn === null) return null

  const days = daysBetween(facts.lastAssignedOn, today)
  return days >= ASSIGN_NEXT_AFTER_DAYS ? build("assign_next", facts, days, {}) : null
}

const isStale = (dueOn: CalendarDate, today: CalendarDate): boolean => daysBetween(dueOn, today) > WINDOW_DAYS

const build = (
  kind: TeacherTodayKind,
  facts: TeacherTodayFacts,
  count: number,
  target: Partial<TeacherTodayGesture>,
): TeacherTodayGesture => ({
  kind,
  classroomPublicId: facts.publicId,
  classroomName: facts.name,
  levelShort: facts.levelShort,
  levelSlug: facts.levelSlug,
  seriesSlug: facts.seriesSlug,
  count,
  assignmentPublicId: null,
  assignmentTitle: null,
  dueOn: null,
  questionNumber: null,
  answered: null,
  ...target,
})

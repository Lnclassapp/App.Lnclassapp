/** Du plus urgent au moins urgent : un seul motif part par passage. */
const PRIORITY = [
  "quiz_prep",
  "assignment_due",
  "assignment_new",
  "announcement",
  "unfinished",
  "result",
  "inactive",
  "teacher_assignment",
] as const
export type PushMotiveKey = (typeof PRIORITY)[number]

/** Ce qui arrive à l'élève : part dès l'événement, à toute heure. */
const EVENTS: readonly PushMotiveKey[] = ["assignment_new", "announcement", "result"]
/** Le seul motif de l'enseignant : ses classes qui ont cours aujourd'hui, sans exercice. */
const TEACHER: PushMotiveKey = "teacher_assignment"
const known = (motive: string): motive is PushMotiveKey => PRIORITY.some((key) => key === motive)

export const PushMotive = {
  PRIORITY,
  ALL: PRIORITY,
  EVENTS,
  /** Ce qu'on rappelle, à l'élève ou à l'enseignant : part entre 6 h et 21 h à Abidjan (ReminderHours). */
  REMINDERS: PRIORITY.filter((motive) => !EVENTS.includes(motive)) as readonly PushMotiveKey[],
  /** Chaque motif a sa case dans l'administration : cochée, il part ; décochée, rien ne part. */
  AUTOMATABLE: PRIORITY,
  /** Les validations du jour écrites avant le 2026-11-27, que l'historique relit : ni l'annonce, ni le rappel de l'enseignant. */
  PLANNABLE: PRIORITY.filter((motive) => motive !== "announcement" && motive !== TEACHER) as readonly PushMotiveKey[],

  /** 0 pour le plus urgent ; un motif inconnu lève, il ne passe pas en silence. */
  rank(motive: string): number {
    if (!known(motive)) throw new Error(`motif inconnu : ${motive}`)
    return PRIORITY.indexOf(motive)
  },
  isValid: known,
  isAutomatable: known,
  audienceOf: (motive: string): "student" | "teacher" => (motive === TEACHER ? "teacher" : "student"),
  isEvent: (motive: string): boolean => EVENTS.some((key) => key === motive),
}

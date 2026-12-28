import type { CalendarDate } from "../../shared/calendar-date.ts"

/** Enseignant actif : un devoir donné, un suivi consulté ou une relance envoyée dans la semaine. */
const TEACHER_ACTIVITY = ["active_day", "followup_viewed", "reminder_sent"] as const

/** Règles figées du Cockpit. */
export const CockpitRules = {
  TEACHER_ACTIVITY,
  /** Élève apprenant : au moins un exercice terminé dans la semaine. */
  LEARNER_EVENT: "exercise_completed",
  /** Classe active : au moins 5 élèves apprenants dans la semaine. */
  ACTIVE_CLASS_MIN_LEARNERS: 5,
  /** Objectif : +5 % par semaine des élèves apprenants. */
  WEEKLY_GROWTH_GOAL: 0.05,
  /** Semaines mesurées hors vacances avant d'afficher un objectif. */
  BASELINE_WEEKS: 4,
  /** Premier jour où le suivi et la relance sont journalisés : « mesuré depuis le 9 déc. 2026 ». */
  TEACHER_ACTIVITY_SINCE: "2026-12-09" satisfies CalendarDate,
  isTeacherActivity: (name: string): boolean => TEACHER_ACTIVITY.some((activity) => activity === name),
} as const

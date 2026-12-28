import { CockpitRules } from "./cockpit-rules.ts"

const ROLES = ["student", "teacher", "school_admin"] as const
export type ActivityRole = (typeof ROLES)[number]

/** Règles figées de l'onglet « Activité ». Élève actif : un jour actif ; direction active : tout fait au journal de rôle school_admin. */
export const ActivityRules = {
  ROLES,
  STUDENT_EVENTS: ["active_day"],
  TEACHER_EVENTS: CockpitRules.TEACHER_ACTIVITY,
  RETENTION_STEPS: [1, 2, 7, 14, 30],
  WEEK_DAYS: 7,
  MONTH_DAYS: 30,
  MAX_RANGE_DAYS: 366,
  MAX_COHORT_DAYS: 31,
} as const

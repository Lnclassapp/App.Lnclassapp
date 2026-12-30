import { type CalendarDate, daysBetween } from "../../shared/calendar-date.ts"
import { round } from "./rounding.ts"

const STUDENT_ACTIVATION_DAYS = 7
const TEACHER_ACTIVATION_STUDENTS = 5
const WEEK_2_DAYS = { min: 8, max: 14 } as const

/** Définitions AARRR ; les requêtes SQL en reprennent les constantes. */
export const Definitions = {
  /** Élève activé : 1er exercice terminé au plus 7 jours après l'inscription (horodatage, pas jour calendaire). */
  STUDENT_ACTIVATION_DAYS,
  /** Enseignant activé : 5 élèves distincts terminent un exercice sous 14 jours de sa première assignation. */
  TEACHER_ACTIVATION_DAYS: 14,
  TEACHER_ACTIVATION_STUDENTS,
  /** « Actifs de J8 à J14 » : actif (active_day) au moins un jour entre J8 et J14 après l'inscription. */
  WEEK_2_DAYS,
  /** Rétention Jn : actif exactement le jour Jn ; semaine Sk : actif au moins un jour entre J(7(k-1)+1) et J(7k). */
  DAYS_PER_WEEK: 7,

  isStudentActivated({ signedUpAt, completedAt }: { signedUpAt: Date; completedAt: Date }): boolean {
    const elapsed = completedAt.getTime() - signedUpAt.getTime()
    return elapsed >= 0 && elapsed <= STUDENT_ACTIVATION_DAYS * 86_400_000
  },

  isTeacherActivated: ({ distinctStudents }: { distinctStudents: number }): boolean => distinctStudents >= TEACHER_ACTIVATION_STUDENTS,

  isActiveWeek2({ signedUpOn, activeOn }: { signedUpOn: CalendarDate; activeOn: CalendarDate }): boolean {
    const days = daysBetween(signedUpOn, activeOn)
    return days >= WEEK_2_DAYS.min && days <= WEEK_2_DAYS.max
  },

  /** Parrainage : inscriptions par parrainage rapportées aux inscrits de la période ; null sans inscrit. */
  k: ({ referralSignups, signups }: { referralSignups: number; signups: number }): number | null =>
    signups > 0 ? round(referralSignups / signups, 2) : null,

  cardShare: ({ carded, active }: { carded: number; active: number }): number | null => Definitions.rate(carded, active),

  /** Pourcentage de 0 à 100, une décimale ; null sur un ensemble vide (jamais 0 %). */
  rate: (part: number, whole: number | null): number | null => (whole !== null && whole > 0 ? round((part * 100) / whole, 1) : null),

  /** Revenu compté au mois d'activation : une annulation retire son montant du mois où elle a lieu. */
  netRevenue: ({ activatedXof, cancelledXof }: { activatedXof: number; cancelledXof: number }): number => activatedXof - cancelledXof,
}

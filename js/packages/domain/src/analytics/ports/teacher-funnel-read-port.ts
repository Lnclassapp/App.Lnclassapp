import type { SchoolWeek } from "../entities/school-week.ts"

const STEPS = [
  "signed_up",
  "school_joined",
  "classes_chosen",
  "link_shared",
  "students_joined",
  "first_assignment",
  "active_class",
] as const
export type TeacherFunnelStep = (typeof STEPS)[number]

/** share : % de la première marche ; conversion : % de la marche précédente (0 à 100, une décimale) ; null sans enseignant. */
export type TeacherFunnelRow = {
  readonly step: TeacherFunnelStep
  readonly count: number
  readonly share: number | null
  readonly conversion: number | null
  readonly medianDays: number | null
}
export type TeacherFunnelDrop = {
  readonly from: TeacherFunnelStep
  readonly to: TeacherFunnelStep
  readonly lost: number
  readonly rate: number
}
export type TeacherFunnelChannel = { readonly channel: string; readonly signups: number; readonly activeRate: number | null }

/** steps suit STEPS ; drops : les deux plus fortes chutes, la plus forte d'abord ; channels : le plus nombreux d'abord. */
export type TeacherFunnel = {
  readonly steps: readonly TeacherFunnelRow[]
  readonly drops: readonly TeacherFunnelDrop[]
  readonly channels: readonly TeacherFunnelChannel[]
}

/** L'entonnoir des enseignants : inscription → classe active. */
export interface TeacherFunnelReadPort {
  /** Inscrits des 4 semaines closes qui finissent à week, suivis 14 jours chacun ; une étape ne compte que si la précédente est franchie. */
  funnel(input: { week: SchoolWeek }): Promise<TeacherFunnel>
}

export const TeacherFunnelReadPort = { STEPS } as const

import type { SchoolNextStep, SchoolTrendStatus } from "@lnclass/domain/analytics/entities/school-trend"
import { z } from "zod"
import { type CockpitFrameModel, CockpitQuery } from "./base.ts"

export const SCHOOL_FILTERS = ["all", "down"] as const
export type SchoolFilter = (typeof SCHOOL_FILTERS)[number]

export type SchoolHealthRowModel = {
  publicId: string
  name: string
  drena: string | null
  learners: number
  /** Élèves apprenants de S-4 à S. */
  series: readonly number[]
  status: SchoolTrendStatus
  /** En pour cent ; null sans point de départ. */
  change: number | null
  nextStep: SchoolNextStep
  teachersActive: number
  teachersTotal: number
  classesActive: number
  classesTotal: number
}

export type SchoolHealthsModel = CockpitFrameModel & {
  filter: SchoolFilter
  /** Établissements de la semaine, avant le filtre ; 0 : rien à montrer. */
  total: number
  counts: Record<SchoolTrendStatus, number>
  rows: SchoolHealthRowModel[]
  /** Lignes derrière « Voir plus (n) ». */
  remaining: number
  /** Le total filtré, quand la liste dépliée s'arrête au plafond. */
  cappedTotal: number | null
}

export const SchoolHealthsQuery = CockpitQuery.extend({ filter: z.string().optional(), more: z.string().optional() })

import type { AarrrStep } from "@lnclass/domain/analytics/ports/aarrr-read-port"
import type { TeacherFunnel } from "@lnclass/domain/analytics/ports/teacher-funnel-read-port"
import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import { z } from "zod"
import { type CockpitFrameModel, CockpitQuery } from "./base.ts"

export const FUNNEL_POPULATIONS = ["teachers", "students"] as const
export type FunnelPopulation = (typeof FUNNEL_POPULATIONS)[number]
/** count : null si la marche n'est pas mesurée. */
export type StudentStepModel = { step: AarrrStep; count: number | null }

export type FunnelsModel = CockpitFrameModel & { from: CalendarDate; to: CalendarDate } & (
    | { population: "teachers"; funnel: TeacherFunnel }
    | { population: "students"; steps: StudentStepModel[] }
  )

export const FunnelsQuery = CockpitQuery.extend({ population: z.string().optional() })

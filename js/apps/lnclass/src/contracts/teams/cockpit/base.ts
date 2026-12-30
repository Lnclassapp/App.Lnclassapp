import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import { z } from "zod"

/** Ce que tout onglet du Cockpit reçoit : la semaine choisie, les 12 dernières semaines closes et l'heure des chiffres. */
export type CockpitFrameModel = {
  /** Le lundi de la semaine choisie. */
  week: CalendarDate
  /** De la plus ancienne à la plus récente. */
  weeks: { monday: CalendarDate; isHoliday: boolean }[]
  rolledUpAt: string | null
  /** Le paramètre `week` tel que demandé, reporté dans les liens ; null s'il n'est pas dans l'adresse. */
  askedWeek: string | null
}

export const CockpitQuery = z.object({ week: z.string().optional() })

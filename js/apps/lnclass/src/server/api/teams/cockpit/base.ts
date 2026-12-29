import { HolidayCalendar } from "@lnclass/domain/analytics/entities/holiday-calendar"
import { SchoolWeek } from "@lnclass/domain/analytics/entities/school-week"
import { toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import type { MiddlewareHandler } from "hono"
import pg from "pg"
import type { CockpitFrameModel } from "#contracts/teams/cockpit/base.ts"
import type { AppEnv, SignedInEnv } from "#server/http/env.ts"
import { notFound } from "#server/http/responses.ts"
import { WeeklyActivesReadRepository } from "#server/infrastructure/analytics/repositories/weekly-actives-read-repository.ts"
import { errorReporter } from "#server/infrastructure/health/error-reporter.ts"
import { SchoolHolidayRepository } from "#server/infrastructure/school/repositories/school-holiday-repository.ts"

const WEEKS_SHOWN = 12

/** Après signedIn() : un compte hors équipe ne reçoit pas de preuve que l'écran existe, donc 404 et pas 403. */
export const teamOrNotFound: MiddlewareHandler<AppEnv & SignedInEnv> = async (c, next) => {
  if (c.var.actor.role !== "team") return notFound(c)
  await next()
}

export type CockpitFrame = { week: SchoolWeek; weeks: SchoolWeek[]; holidays: HolidayCalendar; model: CockpitFrameModel }

/** Le cadre d'un onglet ; une semaine absente, inconnue ou non close vaut la dernière semaine close. */
export async function readFrame(askedWeek: string | undefined): Promise<CockpitFrame> {
  const today = toCalendarDate(new Date())
  const week = SchoolWeek.fromParam(askedWeek, { today })
  const weeks = SchoolWeek.recent(WEEKS_SHOWN, { today })
  const last = SchoolWeek.lastClosed(today)
  const shown = { from: last.shift(1 - WEEKS_SHOWN).monday, to: last.sunday }
  const holidays = new HolidayCalendar(await new SchoolHolidayRepository().between(shown))
  const rolledUpAt = await new WeeklyActivesReadRepository().rolledUpAt()
  return {
    week,
    weeks,
    holidays,
    model: {
      week: week.monday,
      weeks: weeks.map((one) => ({ monday: one.monday, isHoliday: holidays.isHolidayWeek(one) })),
      rolledUpAt: rolledUpAt?.toISOString() ?? null,
      askedWeek: askedWeek ?? null,
    },
  }
}

/** Une lecture en échec ne casse pas l'écran : elle est signalée et vaut null, l'écran répond 500 avec sa phrase d'erreur. */
export async function guarded<T>(screen: string, read: () => Promise<T>, block?: string): Promise<T | null> {
  try {
    return await read()
  } catch (error) {
    if (!(error instanceof pg.DatabaseError)) throw error
    errorReporter.report(error, { handled: true, context: { screen, ...(block && { block }) } })
    return null
  }
}

/** Le premier choix permis égal au texte de l'adresse ; tout le reste vaut le choix par défaut. */
export const choose = <T extends string>(value: string | undefined, allowed: readonly T[], fallback: T): T =>
  allowed.find((one) => one === value) ?? fallback

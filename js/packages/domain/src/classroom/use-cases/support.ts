import type { Actor } from "../../identity/entities/actor.ts"
import type { School } from "../../school/entities/school.ts"
import { toCalendarDate } from "../../shared/calendar-date.ts"
import type { Clock } from "../../shared/clock.ts"
import type { Result } from "../../shared/result.ts"
import type { Classroom } from "../entities/classroom.ts"
import { SchoolYear } from "../entities/school-year.ts"

/** Traverse la transaction pour l'annuler, puis ressort en Result (refusable). */
export class Refused<T = never> extends Error {
  readonly result: Result<T>

  constructor(result: Result<T>) {
    super(result.ok ? "écriture annulée" : `écriture annulée : ${result.code}`)
    this.name = "Refused"
    this.result = result
  }
}

export async function refusable<T>(block: () => Promise<Result<T>>): Promise<Result<T>> {
  try {
    return await block()
  } catch (error) {
    if (error instanceof Refused) return error.result
    throw error
  }
}

/** Après l'accord de la policy : elle refuse tout visiteur. */
export function author(actor: Actor | null): Actor {
  if (actor === null) throw new Error("la policy a laissé passer un visiteur")
  return actor
}

export const currentSchoolYear = (clock: Clock): string => SchoolYear.current(toCalendarDate(clock.now()))

/** La classe existe, elle est de cet établissement et de l'année en cours. */
export const isInCurrentYear = (classroom: Classroom | null, school: School, clock: Clock): classroom is Classroom =>
  classroom !== null && classroom.schoolId === school.id && classroom.schoolYear === currentSchoolYear(clock)

/** Un Hash de Rails : un objet JSON reçu du navigateur, ni tableau ni null. */
export const isJsonObject = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

import { db } from "@lnclass/db"
import { BriefingPrompt } from "@lnclass/domain/crm/entities/briefing-prompt"
import { SchoolUsage } from "@lnclass/domain/crm/entities/school-usage"
import { type CalendarDate, toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { systemClock } from "@lnclass/domain/shared/clock"
import { lastExchanges, maskFor } from "./exchanges.ts"
import { SchoolUsageQuery } from "./school-usage-query.ts"

const EXCHANGES = 5
const FOLLOW_UPS = 5

/** Une école par publicId (le clic) ou par id (le job). */
export type SchoolKey = { publicId: string } | { schoolId: number }

/** Les faits d'une école pour la fiche de briefing : aucun nom d'élève, de contact ni numéro ; requêtes en nombre constant. */
export class BriefingInputsQuery {
  static readonly EXCHANGES = EXCHANGES
  static readonly FOLLOW_UPS = FOLLOW_UPS

  async call(input: SchoolKey & { today?: CalendarDate }): Promise<BriefingPrompt | null> {
    const { today = toCalendarDate(systemClock.now()) } = input
    const schools = db()
      .selectFrom("schools")
      .innerJoin("drenas", "drenas.id", "schools.drena_id")
      .leftJoin("crm_accounts", "crm_accounts.school_id", "schools.id")
      .select(["schools.id", "schools.name", "drenas.name as drenaName", "crm_accounts.stage"])
    const school = await ("schoolId" in input
      ? schools.where("schools.id", "=", input.schoolId)
      : schools.where("schools.public_id", "=", input.publicId)
    ).executeTakeFirst()
    if (!school) return null

    const schoolId = school.id
    const usage = (await new SchoolUsageQuery().call({ schoolIds: [schoolId], today })).get(schoolId) ?? SchoolUsage.none(schoolId)
    const contacts = await db()
      .selectFrom("crm_contacts")
      .where("school_id", "=", schoolId)
      .where("archived_at", "is", null)
      .orderBy("id")
      .select("position")
      .execute()
    const mask = await maskFor(schoolId)
    const followUps = await db()
      .selectFrom("crm_follow_ups")
      .where("status", "=", "open")
      .where("school_id", "=", schoolId)
      .orderBy("due_on")
      .orderBy("id")
      .limit(FOLLOW_UPS)
      .select(["due_on", "reason"])
      .execute()
    return new BriefingPrompt({
      schoolId,
      schoolName: school.name,
      drenaName: school.drenaName,
      stage: usage.stage({ saved: school.stage, today }),
      accountsCount: usage.accountsCount,
      activeStudentsCount: usage.activeStudentsCount,
      lastActivityOn: usage.lastActivityOn,
      contactPositions: contacts.map((contact) => contact.position),
      interactions: await lastExchanges({ schoolId, limit: EXCHANGES, mask }),
      followUps: followUps.map(({ due_on, reason }) => ({ dueOn: due_on, reason: mask(reason) })),
    })
  }
}

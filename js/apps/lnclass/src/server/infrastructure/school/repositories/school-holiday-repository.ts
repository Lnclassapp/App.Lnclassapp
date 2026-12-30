import { db, type SchoolHolidaysTable } from "@lnclass/db"
import { SchoolHoliday } from "@lnclass/domain/school/entities/school-holiday"
import type { SchoolHolidayRepository as SchoolHolidayRepositoryPort } from "@lnclass/domain/school/ports/school-holiday-repository"
import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import { newPublicId } from "@lnclass/domain/shared/public-id"
import { failure, type Result, success } from "@lnclass/domain/shared/result"
import type { Selectable } from "kysely"
import { requestHqPass } from "#server/infrastructure/analytics/gateways/hq-pass.ts"

export class SchoolHolidayRepository implements SchoolHolidayRepositoryPort {
  async all(): Promise<SchoolHoliday[]> {
    const rows = await db().selectFrom("school_holidays").selectAll().orderBy("starts_on", "desc").orderBy("id", "desc").execute()
    return rows.map(toEntity)
  }

  async between({ from, to }: { from: CalendarDate; to: CalendarDate }): Promise<SchoolHoliday[]> {
    const rows = await db()
      .selectFrom("school_holidays")
      .selectAll()
      .where("starts_on", "<=", to)
      .where("ends_on", ">=", from)
      .orderBy("starts_on")
      .orderBy("id")
      .execute()
    return rows.map(toEntity)
  }

  async add({ holiday }: { holiday: SchoolHoliday }): Promise<Result<SchoolHoliday>> {
    const { startsOn, endsOn, label } = holiday
    if (startsOn === null || endsOn === null || label === null) throw new RangeError("période incomplète")
    const now = new Date()
    const row = await db()
      .insertInto("school_holidays")
      .values({ public_id: newPublicId(), starts_on: startsOn, ends_on: endsOn, label, created_at: now, updated_at: now })
      .returningAll()
      .executeTakeFirstOrThrow()
    requestHqPass("full")
    return success(toEntity(row))
  }

  async remove({ publicId }: { publicId: string }): Promise<Result<SchoolHoliday>> {
    const row = await db().deleteFrom("school_holidays").where("public_id", "=", publicId).returningAll().executeTakeFirst()
    if (!row) return failure("not_found")
    requestHqPass("full")
    return success(toEntity(row))
  }
}

const toEntity = (row: Selectable<SchoolHolidaysTable>): SchoolHoliday =>
  new SchoolHoliday({ id: row.id, publicId: row.public_id, startsOn: row.starts_on, endsOn: row.ends_on, label: row.label })

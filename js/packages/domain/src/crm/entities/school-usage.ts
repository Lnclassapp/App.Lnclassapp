import type { CalendarDate } from "../../shared/calendar-date.ts"
import { type DisplayedStage, Stage } from "./stage.ts"

export type SchoolUsageFields = {
  schoolId: number
  accountsCount: number
  activeStudentsCount: number
  lastActivityOn: CalendarDate | null
  firstAttachedOn: CalendarDate | null
}

/** Usage réel d'une école : comptes rattachés, élèves actifs sur 14 jours, dernière activité, premier rattachement. */
export class SchoolUsage {
  readonly schoolId: number
  readonly accountsCount: number
  readonly activeStudentsCount: number
  readonly lastActivityOn: CalendarDate | null
  readonly firstAttachedOn: CalendarDate | null

  constructor(fields: SchoolUsageFields) {
    this.schoolId = fields.schoolId
    this.accountsCount = fields.accountsCount
    this.activeStudentsCount = fields.activeStudentsCount
    this.lastActivityOn = fields.lastActivityOn
    this.firstAttachedOn = fields.firstAttachedOn
  }

  static none(schoolId: number): SchoolUsage {
    return new SchoolUsage({ schoolId, accountsCount: 0, activeStudentsCount: 0, lastActivityOn: null, firstAttachedOn: null })
  }

  stage({ saved, today }: { saved: string | null; today: CalendarDate }): DisplayedStage {
    return Stage.resolve({ saved, accountsCount: this.accountsCount, lastActivityOn: this.lastActivityOn, today })
  }
}

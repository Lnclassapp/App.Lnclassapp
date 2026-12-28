export type SchoolTrendStatus = "at_risk" | "stable" | "growing"
export type SchoolNextStep = "call_director" | "ask_testimonial" | "view_file"

const NEXT_STEPS: Readonly<Record<SchoolTrendStatus, SchoolNextStep>> = {
  at_risk: "call_director",
  growing: "ask_testimonial",
  stable: "view_file",
}

/** Tendance d'un établissement de S-4 (learnersStart) à S (learnersNow) ; recentAssignment : un devoir donné dans les 14 derniers jours. */
export class SchoolTrend {
  /** Baisse de 20 % ou plus : à risque. */
  static readonly RISK_DROP = -20
  /** Hausse de 10 % ou plus : en croissance. */
  static readonly GROWTH = 10
  /** Jours sans devoir qui font un établissement à risque. */
  static readonly QUIET_DAYS = 14
  static readonly NEXT_STEPS = NEXT_STEPS

  readonly learnersStart: number
  readonly learnersNow: number
  readonly recentAssignment: boolean

  constructor(fields: { learnersStart: number; learnersNow: number; recentAssignment: boolean }) {
    this.learnersStart = fields.learnersStart
    this.learnersNow = fields.learnersNow
    this.recentAssignment = fields.recentAssignment
  }

  /** Variation en pour cent ; null sans point de départ (jamais de 0 % inventé). */
  get change(): number | null {
    return this.learnersStart > 0 ? ((this.learnersNow - this.learnersStart) * 100) / this.learnersStart : null
  }

  get status(): SchoolTrendStatus {
    const { change } = this
    if (!this.recentAssignment || (change !== null && change <= SchoolTrend.RISK_DROP)) return "at_risk"
    return change !== null && change >= SchoolTrend.GROWTH ? "growing" : "stable"
  }

  get nextStep(): SchoolNextStep {
    return NEXT_STEPS[this.status]
  }
}

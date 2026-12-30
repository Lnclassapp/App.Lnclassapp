import type { Actor } from "../../identity/entities/actor.ts"
import type { CalendarDate } from "../../shared/calendar-date.ts"
import { type Result, success } from "../../shared/result.ts"
import type { CockpitLevers, CockpitSummary } from "../entities/cockpit-summary.ts"
import { Definitions } from "../entities/definitions.ts"
import type { HolidayCalendar } from "../entities/holiday-calendar.ts"
import { type Lever, LeverMovement } from "../entities/lever-movement.ts"
import type { SchoolWeek } from "../entities/school-week.ts"
import { WeeklyGoal } from "../entities/weekly-goal.ts"
import type { ReadCockpitPolicy } from "../policies/read-cockpit-policy.ts"
import type { CockpitReadPort } from "../ports/cockpit-read-port.ts"
import type { WeeklyActivesReadPort } from "../ports/weekly-actives-read-port.ts"

type Ports = { weeklyActives: Pick<WeeklyActivesReadPort, "series">; cockpit: CockpitReadPort; policy: ReadCockpitPolicy }

/** Le port rend une clé par semaine demandée : son absence est une faute, pas une mesure vide. */
function at<T>(table: ReadonlyMap<CalendarDate, T>, week: SchoolWeek): T {
  const value = table.get(week.monday)
  if (value === undefined) throw new Error(`semaine non lue : ${week.monday}`)
  return value
}

/** La rétention est un taux : « Ce qui a bougé » la dit en points. */
const movable = (levers: CockpitLevers): Lever[] =>
  Object.entries(levers).map(([key, { value, previous }]) => ({
    key,
    current: value,
    previous,
    unit: key === "retention" ? "points" : "percent",
  }))

/** La semaine du Cockpit : North Star, objectif, croissance, leviers, acquisition, revenu. */
export class BuildCockpit {
  readonly #weeklyActives: Ports["weeklyActives"]
  readonly #cockpit: CockpitReadPort
  readonly #policy: ReadCockpitPolicy

  constructor({ weeklyActives, cockpit, policy }: Ports) {
    this.#weeklyActives = weeklyActives
    this.#cockpit = cockpit
    this.#policy = policy
  }

  /** week : la semaine choisie ; weeks : les 12 dernières semaines closes. */
  async call(input: {
    actor: Actor | null
    week: SchoolWeek
    weeks: readonly SchoolWeek[]
    calendar: HolidayCalendar
  }): Promise<Result<CockpitSummary>> {
    const { week, weeks, calendar } = input
    const allowed = this.#policy.call(input)
    if (!allowed.ok) return allowed

    const series = await this.#weeklyActives.series({ role: "student", weeks })
    const goal = new WeeklyGoal({ series, week, calendar })
    const levers = await this.#readLevers(week, goal.previousWeek)
    const { sources, cardsActivated } = await this.#cockpit.inflow({ week })
    return success({
      week,
      learners: series.get(week.monday) || null, // jamais 0 : une semaine sans exercice n'a pas de North Star
      previousLearners: goal.previousValue,
      series,
      goal,
      growth: goal.averageGrowth,
      levers,
      movements: LeverMovement.top(movable(levers)),
      sources,
      cardsActivated,
    })
  }

  async #readLevers(week: SchoolWeek, previous: SchoolWeek | null): Promise<CockpitLevers> {
    const weeks = previous ? [previous, week] : [week]
    const activation = await this.#cockpit.activation({ weeks })
    const retention = await this.#cockpit.retention({ weeks })
    const teachers = await this.#weeklyActives.series({ role: "teacher", weeks })
    const classes = await this.#cockpit.activeClasses({ weeks })
    const retained = (compared: SchoolWeek) => Definitions.rate(at(retention, compared).retained, at(retention, compared).cohort)
    const { activated, signups } = at(activation, week)
    return {
      activated: {
        value: activated,
        previous: previous && at(activation, previous).activated,
        share: Definitions.rate(activated, signups),
      },
      retention: { value: retained(week), previous: previous && retained(previous) },
      teachers: { value: at(teachers, week), previous: previous && at(teachers, previous) },
      classes: { value: at(classes, week), previous: previous && at(classes, previous) },
    }
  }
}

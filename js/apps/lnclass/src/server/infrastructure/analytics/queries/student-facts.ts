import { sql } from "@lnclass/db"
import { Definitions as D } from "@lnclass/domain/analytics/entities/definitions"
import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import type { RawBuilder } from "kysely"
import { Sql } from "./sql.ts"

/** Plus loin que le Jn le plus lointain des cohortes. */
const MAX_OFFSET = 90
/** Semaines S1 à S12 des cohortes. */
const WEEK_STEPS = 12
const SOURCE_EVENTS = ["signup_completed", "lesson_read", "exercise_completed", "active_day", "card_activated"]
const COLUMNS = [
  "user_id",
  "school_id",
  "classroom_id",
  "signed_up_on",
  "signed_up_at",
  "first_lesson_on",
  "first_exercise_on",
  "activated",
  "active_week_2",
  "active_day_7",
  "card_activated_on",
  "last_active_on",
  "active_offsets",
  "active_weeks",
]

const WEEK = sql.lit(D.DAYS_PER_WEEK)
const ROUND_UP = sql.lit(D.DAYS_PER_WEEK - 1)
const LAST_WEEK_DAY = sql.lit(WEEK_STEPS * D.DAYS_PER_WEEK)
const OFFSET = sql.lit(MAX_OFFSET)
const ACTIVATION = sql`INTERVAL '${sql.raw(String(D.STUDENT_ACTIVATION_DAYS))} days'`
const WEEK_2_FIRST = sql.lit(D.WEEK_2_DAYS.min)
const WEEK_2_LAST = sql.lit(D.WEEK_2_DAYS.max)

type Fragment = RawBuilder<unknown>

/** Recalcule les élèves choisis par `filters` d'après les événements jusqu'à `through`. Le premier signup d'un élève fait foi. Colonnes : COLUMNS. */
function select(through: Fragment, filters: Fragment): Fragment {
  const events = (name: string) => sql`FROM analytics_events x WHERE x.user_id = s.user_id AND x.name = ${sql.lit(name)}`
  const firstOn = (name: string) => sql`(SELECT MIN(x.occurred_on) ${events(name)} AND x.occurred_on BETWEEN s.occurred_on AND ${through})`
  return sql`
    SELECT s.user_id, s.school_id, s.classroom_id, s.occurred_on AS signed_up_on, s.occurred_at AS signed_up_at,
           ${firstOn("lesson_read")} AS first_lesson_on,
           ${firstOn("exercise_completed")} AS first_exercise_on,
           EXISTS (SELECT 1 ${events("exercise_completed")} AND x.occurred_on BETWEEN s.occurred_on AND ${through}
                     AND x.occurred_at BETWEEN s.occurred_at AND s.occurred_at + ${ACTIVATION}) AS activated,
           EXISTS (SELECT 1 ${events("active_day")}
                     AND x.occurred_on BETWEEN s.occurred_on + ${WEEK_2_FIRST} AND LEAST(s.occurred_on + ${WEEK_2_LAST}, ${through})) AS active_week_2,
           EXISTS (SELECT 1 ${events("active_day")} AND x.occurred_on = s.occurred_on + ${WEEK} AND x.occurred_on <= ${through}) AS active_day_7,
           ${firstOn("card_activated")} AS card_activated_on,
           (SELECT MAX(x.occurred_on) ${events("active_day")} AND x.occurred_on BETWEEN s.occurred_on AND ${through}) AS last_active_on,
           COALESCE((SELECT array_agg(DISTINCT x.occurred_on - s.occurred_on) ${events("active_day")}
                       AND x.occurred_on BETWEEN s.occurred_on + 1 AND LEAST(s.occurred_on + ${OFFSET}, ${through})), '{}') AS active_offsets,
           COALESCE((SELECT array_agg(DISTINCT (x.occurred_on - s.occurred_on + ${ROUND_UP}) / ${WEEK}) ${events("active_day")}
                       AND x.occurred_on BETWEEN s.occurred_on + 1 AND LEAST(s.occurred_on + ${LAST_WEEK_DAY}, ${through})), '{}') AS active_weeks
    FROM (SELECT DISTINCT ON (user_id) * FROM analytics_events
          WHERE name = 'signup_completed' AND role = 'student' AND user_id IS NOT NULL AND occurred_on <= ${through} ${filters}
          ORDER BY user_id, occurred_at, id) s`
}

/** Rollup d'un jour : recalcule les élèves qui ont un événement ce jour-là, d'après les événements jusqu'à `through` ; rejouable. */
function upsert({ day, through }: { day: CalendarDate; through: CalendarDate }): Fragment {
  const filters = sql`AND user_id IN (SELECT user_id FROM analytics_events WHERE occurred_on = ${Sql.day(day)} AND user_id IS NOT NULL)`
  const updates = COLUMNS.filter((column) => column !== "user_id").map((column) => `${column} = EXCLUDED.${column}`)
  return sql`
    INSERT INTO analytics_student_facts (${sql.raw(COLUMNS.join(", "))})
    ${select(Sql.day(through), filters)}
    ON CONFLICT (user_id) DO UPDATE SET ${sql.raw(updates.join(", "))}`
}

/**
 * Lecture à jour (CTE nommée `as`, colonne `d` = jour d'inscription) : les faits agrégés, complétés pour les élèves qui ont des événements
 * plus récents que le dernier jour agrégé. On ne relit que ces événements-là : les chiffres du jour ne dépendent pas de la fraîcheur de l'agrégat.
 */
function cte(input: { from: CalendarDate; to: CalendarDate; schoolId: number | null; classroomId: number | null; as?: string }): Fragment {
  const signedUp = (column: string) =>
    sql`${sql.raw(column)} BETWEEN ${Sql.day(input.from)} AND ${Sql.day(input.to)} ${Sql.scope({ schoolId: input.schoolId, classroomId: input.classroomId })}`
  return sql`
    facts_rolled AS (SELECT COALESCE(MAX(day), DATE '0001-01-01') AS d FROM analytics_daily_counts),
    facts_tail AS MATERIALIZED (
      SELECT e.id, e.user_id, e.name, e.role, e.school_id, e.classroom_id, e.occurred_on, e.occurred_at
      FROM analytics_events e, facts_rolled r
      WHERE e.name = ANY(${SOURCE_EVENTS}) AND e.occurred_on > r.d AND e.user_id IS NOT NULL
    ),
    facts_heads AS (
      SELECT f.user_id, f.school_id, f.classroom_id, f.signed_up_on, f.signed_up_at, f.activated, f.first_lesson_on, f.first_exercise_on,
             f.active_week_2, f.active_day_7, f.card_activated_on, f.active_offsets, f.active_weeks
      FROM analytics_student_facts f
      WHERE ${signedUp("signed_up_on")} AND EXISTS (SELECT 1 FROM facts_tail t WHERE t.user_id = f.user_id)
      UNION ALL
      SELECT s.user_id, s.school_id, s.classroom_id, s.occurred_on, s.occurred_at, FALSE, NULL::date, NULL::date, FALSE, FALSE, NULL::date,
             '{}'::integer[], '{}'::integer[]
      FROM (SELECT DISTINCT ON (user_id) * FROM facts_tail
            WHERE name = 'signup_completed' AND role = 'student' AND ${signedUp("occurred_on")}
            ORDER BY user_id, occurred_at, id) s
      WHERE NOT EXISTS (SELECT 1 FROM analytics_student_facts f WHERE f.user_id = s.user_id)
    ),
    facts_delta AS (
      SELECT h.user_id,
             MIN(t.occurred_on) FILTER (WHERE t.name = 'lesson_read' AND t.occurred_on >= h.signed_up_on) AS first_lesson_on,
             MIN(t.occurred_on) FILTER (WHERE t.name = 'exercise_completed' AND t.occurred_on >= h.signed_up_on) AS first_exercise_on,
             BOOL_OR(t.name = 'exercise_completed' AND t.occurred_on >= h.signed_up_on
                     AND t.occurred_at BETWEEN h.signed_up_at AND h.signed_up_at + ${ACTIVATION}) AS activated,
             BOOL_OR(t.name = 'active_day'
                     AND t.occurred_on BETWEEN h.signed_up_on + ${WEEK_2_FIRST} AND h.signed_up_on + ${WEEK_2_LAST}) AS active_week_2,
             BOOL_OR(t.name = 'active_day' AND t.occurred_on = h.signed_up_on + ${WEEK}) AS active_day_7,
             MIN(t.occurred_on) FILTER (WHERE t.name = 'card_activated' AND t.occurred_on >= h.signed_up_on) AS card_activated_on,
             ARRAY_AGG(DISTINCT t.occurred_on - h.signed_up_on)
               FILTER (WHERE t.name = 'active_day' AND t.occurred_on BETWEEN h.signed_up_on + 1 AND h.signed_up_on + ${OFFSET}) AS active_offsets,
             ARRAY_AGG(DISTINCT (t.occurred_on - h.signed_up_on + ${ROUND_UP}) / ${WEEK})
               FILTER (WHERE t.name = 'active_day' AND t.occurred_on BETWEEN h.signed_up_on + 1 AND h.signed_up_on + ${LAST_WEEK_DAY}) AS active_weeks
      FROM facts_heads h JOIN facts_tail t ON t.user_id = h.user_id
      GROUP BY h.user_id, h.signed_up_on, h.signed_up_at
    ),
    ${sql.id(input.as ?? "sf")} AS (
      SELECT user_id, school_id, classroom_id, signed_up_on AS d, activated, first_lesson_on, first_exercise_on, active_week_2,
             active_day_7, card_activated_on, active_offsets, active_weeks
      FROM analytics_student_facts f
      WHERE ${signedUp("signed_up_on")} AND NOT EXISTS (SELECT 1 FROM facts_tail t WHERE t.user_id = f.user_id)
      UNION ALL
      SELECT h.user_id, h.school_id, h.classroom_id, h.signed_up_on, h.activated OR COALESCE(x.activated, FALSE),
             COALESCE(h.first_lesson_on, x.first_lesson_on), COALESCE(h.first_exercise_on, x.first_exercise_on),
             h.active_week_2 OR COALESCE(x.active_week_2, FALSE), h.active_day_7 OR COALESCE(x.active_day_7, FALSE),
             COALESCE(h.card_activated_on, x.card_activated_on), h.active_offsets || COALESCE(x.active_offsets, '{}'),
             ARRAY(SELECT DISTINCT w FROM unnest(h.active_weeks || COALESCE(x.active_weeks, '{}')) AS w)
      FROM facts_heads h LEFT JOIN facts_delta x ON x.user_id = h.user_id
    )`
}

/**
 * Un fait par élève inscrit : premières lecture et épreuve, activation à 7 jours, semaine 2, J7, carte, jours actifs relatifs à l'inscription.
 * `upsert` écrit (rollup), `cte` lit avec les jours pas encore agrégés.
 */
export const StudentFacts = { MAX_OFFSET, WEEK_STEPS, SOURCE_EVENTS, COLUMNS, upsert, cte }

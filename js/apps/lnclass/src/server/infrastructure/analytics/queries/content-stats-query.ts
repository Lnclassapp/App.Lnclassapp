import { db, sql } from "@lnclass/db"
import { ContentRules as Rules } from "@lnclass/domain/analytics/entities/content-rules"
import type {
  ContentCoverage,
  ContentStatsReadPort,
  ContentTotals,
  WeakExercise,
} from "@lnclass/domain/analytics/ports/content-stats-read-port"
import { addDays, type CalendarDate, startOfDay } from "@lnclass/domain/shared/calendar-date"

export type ProgramLabel = { slug: string; name: string }
type Period = { from: CalendarDate; to: CalendarDate }

const CLOSED = [...Rules.CLOSED_STATUSES]
const bounds = ({ from, to }: Period) => ({ start: startOfDay(from), stop: startOfDay(addDays(to, 1)) })

/** Onglet « Contenus » du Cockpit. Une séance compte à sa date de début, en heure d'Abidjan ; seules les terminées ou abandonnées comptent. */
export class ContentStatsQuery implements ContentStatsReadPort {
  /** La couverture et les indicateurs de l'écran la lisent tous deux : gardée pour la durée de vie de la query. */
  readonly #coverage = new Map<string, Promise<ContentCoverage[]>>()

  async weakExercises({ limit, ...period }: Period & { limit: number }): Promise<{ rows: WeakExercise[]; total: number }> {
    const rows = (await exerciseRows(period))
      .filter((row) => Rules.isWeak(row))
      .sort((a, b) => b.lostSessions - a.lostSessions || (a.title < b.title ? -1 : Number(a.title > b.title)))
    return { rows: rows.slice(0, limit), total: rows.length }
  }

  /** Abandon moyen : toutes les séances closes, sans pondérer par exercice. */
  async totals(period: Period): Promise<ContentTotals> {
    const counts = await pooledCounts(period)
    const lessons = await this.coverage(period)
    return {
      exercisesDoneEnough: counts.enough,
      abandonmentRate: Rules.rate(counts.abandoned, counts.closed),
      lessonsWithoutPractice: lessons.reduce((sum, row) => sum + row.published - row.done, 0),
    }
  }

  /** « Fait » : une séance terminée sur un exercice de la leçon pendant la période. */
  coverage({ from, to }: Period): Promise<ContentCoverage[]> {
    const key = `${from}:${to}`
    const rows = this.#coverage.get(key) ?? readCoverage({ from, to })
    this.#coverage.set(key, rows)
    return rows
  }

  /** Niveaux et matières (nom court) dans l'ordre du programme, pour les en-têtes du tableau de couverture. */
  async labels(): Promise<{ levels: ProgramLabel[]; materials: ProgramLabel[] }> {
    const levels = await db().selectFrom("levels").select(["slug", "name"]).orderBy("position").execute()
    const materials = await db()
      .selectFrom("materials")
      .select(["slug", "shortname as name"])
      .orderBy("position", (order) => order.asc().nullsLast())
      .orderBy("name")
      .execute()
    return { levels, materials }
  }
}

async function readCoverage(period: Period): Promise<ContentCoverage[]> {
  const { start, stop } = bounds(period)
  const { rows } = await sql<ContentCoverage>`
    WITH done AS (
      SELECT DISTINCT exercises.course_id FROM exercise_sessions JOIN exercises ON exercises.id = exercise_sessions.exercise_id
      WHERE exercise_sessions.status = 'completed' AND exercise_sessions.started_at >= ${start} AND exercise_sessions.started_at < ${stop}
    )
    SELECT levels.slug AS level, materials.slug AS material, COUNT(done.course_id) AS done, COUNT(*) AS published
    FROM courses JOIN levels ON levels.id = courses.level_id JOIN materials ON materials.id = courses.material_id
    LEFT JOIN done ON done.course_id = courses.id
    WHERE courses.status = 'published'
    GROUP BY levels.slug, materials.slug, levels.position, materials.position, materials.name
    ORDER BY levels.position, materials.position NULLS LAST, materials.name`.execute(db())
  return rows
}

/** Un exercice publié par ligne, avec au moins MIN_SESSIONS séances closes : une seule passe sur les séances de la période. */
async function exerciseRows(period: Period): Promise<WeakExercise[]> {
  const { start, stop } = bounds(period)
  type Row = { public_id: string; title: string; sessions: number; answered: number; correct: number; abandoned: number; lost: number }
  const { rows } = await sql<Row>`
    SELECT exercises.public_id, exercises.title, COUNT(*) AS sessions, SUM(exercise_sessions.answered_count) AS answered,
           SUM(exercise_sessions.correct_count) AS correct,
           COUNT(*) FILTER (WHERE exercise_sessions.status = 'abandoned') AS abandoned,
           COUNT(*) FILTER (WHERE exercise_sessions.status = 'abandoned'
                            OR (exercise_sessions.status = 'completed'
                                AND exercise_sessions.score_percent < ${Rules.WEAK_CORRECT_PERCENT})) AS lost
    FROM exercise_sessions JOIN exercises ON exercises.id = exercise_sessions.exercise_id
    WHERE exercise_sessions.started_at >= ${start} AND exercise_sessions.started_at < ${stop}
      AND exercise_sessions.status = ANY(${CLOSED}) AND exercises.status = 'published'
    GROUP BY exercises.id HAVING COUNT(*) >= ${Rules.MIN_SESSIONS}`.execute(db())
  return rows.map((row) => ({
    exerciseId: row.public_id,
    title: row.title,
    sessions: row.sessions,
    correctRate: Rules.rate(row.correct, row.answered),
    abandonmentRate: Rules.rate(row.abandoned, row.sessions),
    lostSessions: row.lost,
  }))
}

/** Toutes les séances closes de la période (exercices publiés ou non), et le nombre d'exercices publiés faits assez souvent. */
async function pooledCounts(period: Period): Promise<{ closed: number; abandoned: number; enough: number }> {
  const { start, stop } = bounds(period)
  const { rows } = await sql<{ closed: number; abandoned: number; enough: number }>`
    WITH per AS (
      SELECT exercise_id, COUNT(*) AS closed, COUNT(*) FILTER (WHERE status = 'abandoned') AS abandoned
      FROM exercise_sessions WHERE started_at >= ${start} AND started_at < ${stop} AND status = ANY(${CLOSED}) GROUP BY exercise_id
    )
    SELECT COALESCE(SUM(per.closed), 0) AS closed, COALESCE(SUM(per.abandoned), 0) AS abandoned,
           COUNT(*) FILTER (WHERE per.closed >= ${Rules.MIN_SESSIONS} AND exercises.status = 'published') AS enough
    FROM per JOIN exercises ON exercises.id = per.exercise_id`.execute(db())
  return rows[0] ?? { closed: 0, abandoned: 0, enough: 0 }
}

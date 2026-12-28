import { sql } from "@lnclass/db"
import type { LevelAudience } from "@lnclass/domain/catalog/entities/level-audience"
import type { RawBuilder, SqlBool } from "kysely"

/** La règle de ReadOwnLevelPolicy en SQL, à poser sur une requête qui lit `courses` : niveau d'une classe, série vide ou de cette classe. */
export const AudienceFilter = {
  courses(audience: LevelAudience): RawBuilder<SqlBool> {
    if (audience.isEmpty) return sql<SqlBool>`false`
    const pairs = audience.pairs.map(([levelId, seriesId]) =>
      seriesId === null
        ? sql`(courses.level_id = ${levelId} AND courses.series_id IS NULL)`
        : sql`(courses.level_id = ${levelId} AND (courses.series_id IS NULL OR courses.series_id = ${seriesId}))`,
    )
    return sql<SqlBool>`(${sql.join(pairs, sql` OR `)})`
  },
}

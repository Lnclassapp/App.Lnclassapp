# 🔌 INFRA · Queries::Analytics::ContentStatsQuery
# Rôle : onglet « Contenus » du Cockpit : exercices à corriger, indicateurs, couverture du programme ; lit exercise_sessions (index sur started_at) et le catalogue publié, lecture seule
# ADR  : XXXX (événements d'usage v2) §4.2 · UDR : XXXX (cockpit de l'équipe) § Contenus
module Queries
  module Analytics
    class ContentStatsQuery
      Rules = Entities::Analytics::ContentRules

      # → { rows: [{ exercise_id:, title:, sessions:, correct_rate:, abandonment_rate:, lost_sessions: }], total: }
      # Une séance compte à sa date de début, en heure d'Abidjan ; seules les séances terminées ou abandonnées comptent.
      def weak_exercises(from:, to:, limit:)
        rows = exercise_rows(from:, to:).select { Rules.weak?(**it.slice(:sessions, :correct_rate, :abandonment_rate)) }
        rows.sort_by! { |row| [ -row[:lost_sessions], row[:title] ] }
        { rows: rows.first(limit).map { it.except(:id) }, total: rows.size }
      end

      # → { exercises_done_enough:, abandonment_rate:, lessons_without_practice: } ; abandon moyen : toutes les séances closes, sans pondérer par exercice
      def totals(from:, to:)
        counts = pooled_counts(from:, to:)
        lessons = coverage(from:, to:)
        { exercises_done_enough: counts[:enough], abandonment_rate: Rules.rate(counts[:abandoned], counts[:closed]),
          lessons_without_practice: lessons.sum { it[:published] - it[:done] } }
      end

      # → [{ level:, material:, done:, published: }] ; « fait » : une séance terminée sur un exercice de la leçon pendant la période ;
      # gardé pour la durée de la requête (la couverture et les indicateurs de l'écran la lisent tous deux)
      def coverage(from:, to:)
        @coverage ||= {}
        @coverage[[ from, to ]] ||= select(<<~SQL, **bounds(from, to)).map { it.symbolize_keys.slice(:level, :material, :done, :published) }
          WITH done AS (
            SELECT DISTINCT exercises.course_id FROM exercise_sessions JOIN exercises ON exercises.id = exercise_sessions.exercise_id
            WHERE exercise_sessions.status = 'completed' AND exercise_sessions.started_at >= :start AND exercise_sessions.started_at < :stop
          )
          SELECT levels.slug AS level, materials.slug AS material, COUNT(*) AS published, COUNT(done.course_id) AS done
          FROM courses JOIN levels ON levels.id = courses.level_id JOIN materials ON materials.id = courses.material_id
          LEFT JOIN done ON done.course_id = courses.id
          WHERE courses.status = 'published'
          GROUP BY levels.slug, materials.slug, levels.position, materials.position, materials.name
          ORDER BY levels.position, materials.position NULLS LAST, materials.name
        SQL
      end

      # Niveaux et matières dans l'ordre du programme, pour les en-têtes du tableau de couverture.
      # → { levels: [{ slug:, name: }], materials: [{ slug:, name: (nom court) }] }
      def labels
        { levels: Orm::Level.order(:position).pluck(:slug, :name).map { |slug, name| { slug:, name: } },
          materials: Orm::Material.order(Arel.sql("position NULLS LAST"), :name).pluck(:slug, :shortname).map { |slug, name| { slug:, name: } } }
      end

      private

      def bounds(from, to) = { start: from.in_time_zone.beginning_of_day, stop: (to + 1).in_time_zone.beginning_of_day }

      def select(sql, **binds)
        connection = Orm::ExerciseSession.connection
        connection.select_all(Orm::ExerciseSession.sanitize_sql_array([ sql, binds.merge(closed: Rules::CLOSED_STATUSES, weak: Rules::WEAK_CORRECT_PERCENT) ])).to_a
      end

      # Un exercice publié par ligne, avec au moins MIN_SESSIONS séances closes sur la période : une seule passe sur les séances de la période.
      def exercise_rows(from:, to:)
        select(<<~SQL, min: Rules::MIN_SESSIONS, **bounds(from, to)).map { row_for(it) }
          SELECT exercises.public_id, exercises.title, COUNT(*) AS sessions, SUM(exercise_sessions.answered_count) AS answered,
                 SUM(exercise_sessions.correct_count) AS correct,
                 COUNT(*) FILTER (WHERE exercise_sessions.status = 'abandoned') AS abandoned,
                 COUNT(*) FILTER (WHERE exercise_sessions.status = 'abandoned'
                                  OR (exercise_sessions.status = 'completed' AND exercise_sessions.score_percent < :weak)) AS lost
          FROM exercise_sessions JOIN exercises ON exercises.id = exercise_sessions.exercise_id
          WHERE exercise_sessions.started_at >= :start AND exercise_sessions.started_at < :stop
            AND exercise_sessions.status IN (:closed) AND exercises.status = 'published'
          GROUP BY exercises.id HAVING COUNT(*) >= :min
        SQL
      end

      def row_for(row)
        sessions = row["sessions"]
        { exercise_id: row["public_id"], title: row["title"], sessions:, correct_rate: Rules.rate(row["correct"], row["answered"]),
          abandonment_rate: Rules.rate(row["abandoned"], sessions), lost_sessions: row["lost"] }
      end

      # Toutes les séances closes de la période (exercices publiés ou non), et le nombre d'exercices publiés faits assez souvent.
      def pooled_counts(from:, to:)
        row = select(<<~SQL, min: Rules::MIN_SESSIONS, **bounds(from, to)).first
          WITH per AS (
            SELECT exercise_id, COUNT(*) AS closed, COUNT(*) FILTER (WHERE status = 'abandoned') AS abandoned
            FROM exercise_sessions WHERE started_at >= :start AND started_at < :stop AND status IN (:closed) GROUP BY exercise_id
          )
          SELECT COALESCE(SUM(per.closed), 0) AS closed, COALESCE(SUM(per.abandoned), 0) AS abandoned,
                 COUNT(*) FILTER (WHERE per.closed >= :min AND exercises.status = 'published') AS enough
          FROM per JOIN exercises ON exercises.id = per.exercise_id
        SQL
        { closed: row["closed"].to_i, abandoned: row["abandoned"].to_i, enough: row["enough"].to_i }
      end
    end
  end
end

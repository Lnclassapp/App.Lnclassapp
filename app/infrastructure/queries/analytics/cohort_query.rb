# 🔌 INFRA · Queries::Analytics::CohortQuery
# Rôle : rétention par cohorte d'inscription (jour J1→J30, semaine S1→S12, Jn au choix) mesurée en active_day ; 2 requêtes
# ADR  : XXXX (journal d'événements) · UDR : XXXX (tableau de bord AARRR)
module Queries
  module Analytics
    # Même méthode et mêmes arguments que Ports::Analytics::AarrrReadPort#cohorts. Taux de 0 à 100 (une décimale), cohortes les plus
    # récentes d'abord. Une cellule n'existe (non nil) que si le pas est clos pour toute la cohorte : le jour Jn doit être passé.
    class CohortQuery
      D = Entities::Analytics::Definitions

      DAY_STEPS = 30
      WEEK_STEPS = 12
      MAX_NTH = 90

      def initialize(today: -> { Time.now.utc.to_date }, cache: Rails.cache)
        @today = today
        @cache = cache
      end

      def cohorts(grain:, from:, to:, step: nil, population: :students, school_id: nil, classroom_id: nil)
        steps_for(grain, step) # refuse tout de suite un grain ou un pas invalide, hors cache
        Sql.cached(@cache, :cohorts, grain, from, to, step, population, school_id, classroom_id, @today.call) do
          read_cohorts(grain:, from:, to:, step:, population:, school_id:, classroom_id:)
        end
      end

      private

      def read_cohorts(grain:, from:, to:, step:, population:, school_id:, classroom_id:)
        steps = steps_for(grain, step)
        binds = Sql.binds(school_id:, classroom_id:, from:, to:, role: Sql.role_for(population), step:)
        scope = Sql.scope(school_id:, classroom_id:)
        key = grain == :week ? "date_trunc('week', occurred_on)::date" : "occurred_on"
        cohort_sql = "SELECT #{key} AS cohort, COUNT(DISTINCT user_id) AS size, MAX(occurred_on) AS last_day FROM analytics_events " \
                     "WHERE name = 'signup_completed' AND role = :role AND user_id IS NOT NULL " \
                     "AND occurred_on BETWEEN :from AND :to#{scope} GROUP BY 1"
        sizes = Sql.rows(cohort_sql, binds)
        return [] if sizes.empty?

        actives = Sql.rows(actives_sql(grain, scope, key), binds).to_h { [ [ Sql.date(it["cohort"]), it["step"] ], it["active"] ] }
        sizes.sort_by { -Sql.date(it["cohort"]).jd }.map do |row|
          cohort = Sql.date(row["cohort"])
          last_day = Sql.date(row["last_day"])
          cells = steps.map { |n| cell(grain, n, last_day, row["size"], actives[[ cohort, n ]] || 0) }
          { cohort:, size: row["size"], cells: }
        end
      end

      def steps_for(grain, step)
        case grain
        when :day then (1..DAY_STEPS).to_a
        when :week then (1..WEEK_STEPS).to_a
        when :nth
          raise ArgumentError, "pas Jn entre 1 et #{MAX_NTH} requis" unless step.is_a?(Integer) && (1..MAX_NTH).cover?(step)

          [ step ]
        else raise ArgumentError, "grain inconnu : #{grain.inspect}"
        end
      end

      # Vide tant que le dernier jour du pas n'est pas passé (le jour en cours n'est pas clos).
      def cell(grain, step, last_signup_day, size, active)
        closing = last_signup_day + (grain == :week ? step * D::DAYS_PER_WEEK : step)
        return nil unless closing < @today.call

        { step:, active:, rate: D.rate(active, size) }
      end

      def actives_sql(grain, scope, key)
        window, step_expr = case grain
        when :day then [ "a.occurred_on BETWEEN s.d + 1 AND s.d + #{DAY_STEPS}", "(a.occurred_on - s.d)" ]
        when :week then [ "a.occurred_on BETWEEN s.d + 1 AND s.d + #{WEEK_STEPS * D::DAYS_PER_WEEK}",
                          "((a.occurred_on - s.d) + #{D::DAYS_PER_WEEK - 1}) / #{D::DAYS_PER_WEEK}" ]
        else [ "a.occurred_on = s.d + :step", ":step" ]
        end
        # Un actif par élève et par jour (clé d'unicité) : à un jour précis, compter les lignes suffit ; sur une semaine, il faut dédoubler.
        count = grain == :week ? "COUNT(DISTINCT s.user_id)" : "COUNT(*)"
        <<~SQL
          WITH s AS (
            SELECT user_id, occurred_on AS d, #{key} AS cohort FROM analytics_events
            WHERE name = 'signup_completed' AND role = :role AND user_id IS NOT NULL AND occurred_on BETWEEN :from AND :to#{scope}
          ), a AS MATERIALIZED (
            SELECT user_id, occurred_on FROM analytics_events WHERE name = 'active_day' AND occurred_on > :from
          )
          SELECT s.cohort, #{step_expr} AS step, #{count} AS active
          FROM s JOIN a ON a.user_id = s.user_id AND #{window}
          GROUP BY 1, 2
        SQL
      end
    end
  end
end

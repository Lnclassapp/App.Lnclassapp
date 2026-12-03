# 🔌 INFRA · Queries::Analytics::SchoolTableQuery
# Rôle : tableau par établissement (inscrits, activés, actifs 7 j, k, revenu), trié et paginé par 25 ; une seule requête
# ADR  : XXXX (journal d'événements) · UDR : XXXX (tableau de bord AARRR)
module Queries
  module Analytics
    # Même méthode et mêmes arguments que Ports::Analytics::AarrrReadPort#schools. Établissements ayant au moins une mesure sur la période.
    class SchoolTableQuery
      D = Entities::Analytics::Definitions

      PER_PAGE = 25
      DEFAULT_SORT = :active_7d
      ORDER = { active_7d: "COALESCE(act.n, 0)", signups: "COALESCE(a.signups, 0)", activated: "COALESCE(a.activated, 0)",
                k: "COALESCE(ref.n::float / NULLIF(a.signups, 0), 0)", revenue_xof: "COALESCE(rev.xof, 0)" }.freeze

      def initialize(cache: Rails.cache, today: -> { Time.now.utc.to_date })
        @cache = cache
        @today = today
      end

      def schools(from:, to:, sort: DEFAULT_SORT, page: 1, population: :students)
        Sql.cached(@cache, :schools, from, to, sort.to_s, page.to_i, population, @today.call) do
          read_schools(from:, to:, sort:, page:, population:)
        end
      end

      private

      def read_schools(from:, to:, sort:, page:, population:)
        population_role = Sql.role_for(population)
        order = ORDER.fetch(sort.to_s.to_sym, ORDER.fetch(DEFAULT_SORT))
        binds = { role: population_role, su_from: from, from:, to:, active_from: to - (D::DAYS_PER_WEEK - 1),
                  school_id: nil, classroom_id: nil, limit: PER_PAGE, offset: ([ page.to_i, 1 ].max - 1) * PER_PAGE }
        rows = Sql.rows(sql(population, order), binds)
        { rows: rows.map { row_for(it) }, total: rows.first ? rows.first["total"] : total_beyond_last_page(binds, population) }
      end

      def row_for(row)
        signups = row["signups"]
        { school_id: row["school_id"], name: row["name"], signups:, activated: row["activated"], active_7d: row["active_7d"],
          k: D.k(referral_signups: row["referrals"], signups:), revenue_xof: row["revenue_xof"] }
      end

      # Page vide au-delà de la dernière : le total reste celui de l'ensemble.
      def total_beyond_last_page(binds, population)
        first_page = Sql.rows(sql(population, ORDER.fetch(DEFAULT_SORT)), binds.merge(offset: 0)).first
        first_page ? first_page["total"] : 0
      end

      def sql(population, order)
        <<~SQL
          WITH #{Sql.signups_with_activation(population)},
          a AS (
            SELECT school_id, COUNT(*) AS signups, COUNT(*) FILTER (WHERE activated) AS activated
            FROM su WHERE school_id IS NOT NULL GROUP BY school_id
          ),
          act AS (
            SELECT school_id, COUNT(DISTINCT user_id) AS n FROM analytics_events
            WHERE name = 'active_day' AND role = :role AND school_id IS NOT NULL AND occurred_on BETWEEN :active_from AND :to
            GROUP BY school_id
          ),
          ref AS (
            SELECT school_id, COUNT(*) AS n FROM analytics_events
            WHERE name = 'referral_signup' AND role = :role AND school_id IS NOT NULL AND occurred_on BETWEEN :from AND :to
            GROUP BY school_id
          ),
          rev AS (
            SELECT school_id, SUM(CASE name WHEN 'card_activated' THEN (properties->>'price_xof')::bigint
                                            ELSE -(properties->>'price_xof')::bigint END)::bigint AS xof
            FROM analytics_events
            WHERE name IN ('card_activated', 'card_cancelled') AND school_id IS NOT NULL AND occurred_on BETWEEN :from AND :to
            GROUP BY school_id
          ),
          ids AS (SELECT school_id FROM a UNION SELECT school_id FROM act UNION SELECT school_id FROM ref UNION SELECT school_id FROM rev)
          SELECT ids.school_id, sc.name, COALESCE(a.signups, 0) AS signups, COALESCE(a.activated, 0) AS activated,
                 COALESCE(act.n, 0) AS active_7d, COALESCE(ref.n, 0) AS referrals, COALESCE(rev.xof, 0) AS revenue_xof,
                 COUNT(*) OVER () AS total
          FROM ids
          JOIN schools sc ON sc.id = ids.school_id
          LEFT JOIN a ON a.school_id = ids.school_id
          LEFT JOIN act ON act.school_id = ids.school_id
          LEFT JOIN ref ON ref.school_id = ids.school_id
          LEFT JOIN rev ON rev.school_id = ids.school_id
          ORDER BY #{order} DESC, sc.name, ids.school_id
          LIMIT :limit OFFSET :offset
        SQL
      end
    end
  end
end

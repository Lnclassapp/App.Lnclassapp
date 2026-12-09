# 🔌 INFRA · Queries::Analytics::AarrrQuery
# Rôle : l'entonnoir des élèves en six marches (onglet « Entonnoirs » du Cockpit), lu dans les agrégats quotidiens, l'agrégat par élève et le journal ; lecture seule, 2 requêtes
# ADR  : XXXX (journal d'événements) §4.6 · UDR : XXXX (cockpit de l'équipe) § Entonnoirs
module Queries
  module Analytics
    # Même méthode et mêmes arguments que Ports::Analytics::AarrrReadPort#funnel. Les tuiles, la ventilation par classe, les cohortes et le tableau par
    # établissement de l'ancien écran AARRR ont disparu avec lui (vague 2, Lot 0) ; les onglets du Cockpit ont leurs propres requêtes.
    class AarrrQuery
      STEPS = %i[visits signups first_lesson_read first_exercise_completed active_week_2 card_activated].freeze
      FIRST_EVENT = { visits: "visit_landed", signups: "signup_completed", first_lesson_read: "lesson_read",
                      first_exercise_completed: "exercise_completed", active_week_2: "active_day", card_activated: "card_activated" }.freeze

      # `cache` : les chiffres sont gardés 10 minutes par filtre (ADR §4.5) ; un NullStore le désactive.
      def initialize(cache: Rails.cache)
        @cache = cache
      end

      def funnel(from:, to:, school_id: nil, classroom_id: nil)
        Sql.cached(@cache, :funnel, from, to, school_id, classroom_id) { read_funnel(from:, to:, school_id:, classroom_id:) }
      end

      def read_funnel(from:, to:, school_id:, classroom_id:)
        binds = Sql.binds(school_id:, classroom_id:, from:, to:, c_from: from, c_to: to, names: [ "visit_landed" ])
        edge = visits_and_firsts(binds, school_id)
        cohort = cohort_counts(binds, school_id, classroom_id)
        counts = { visits: edge[:visits], **cohort }
        STEPS.map do |step|
          { step:, count: counts[step], since: since(edge[:firsts][step], from) }
        end
      end

      private :read_funnel

      private

      def since(first, from) = first && first > from ? first : nil

      def visits_and_firsts(binds, school_id)
        firsts = FIRST_EVENT.map { |step, name| "(SELECT MIN(occurred_on) FROM analytics_events WHERE name = '#{name}') AS first_#{step}" }
        visits = school_id ? "NULL::bigint" : "(SELECT SUM(events)::bigint FROM c)"
        with = school_id ? "" : "WITH #{Sql.counts_cte}"
        row = Sql.rows("#{with} SELECT #{visits} AS visits, #{firsts.join(', ')}", binds).first
        { visits: row["visits"], firsts: FIRST_EVENT.keys.index_with { Sql.date(row["first_#{it}"]) } }
      end

      # Les élèves inscrits dans la période (CTE `s`, lue dans l'agrégat par élève) avec ce qu'ils ont fait ensuite, n'importe quand.
      def signups_cte(school_id, classroom_id) = StudentFacts.cte(from: ":from", to: ":to", school_id:, classroom_id:, as: "s")

      # Condition d'une marche sur `s`, un fait de l'élève. Un fait n'est compté qu'à partir de l'inscription.
      def predicate(step)
        { signups: "TRUE", first_lesson_read: "s.first_lesson_on IS NOT NULL", first_exercise_completed: "s.first_exercise_on IS NOT NULL",
          card_activated: "s.card_activated_on IS NOT NULL", active_week_2: "s.active_week_2" }.fetch(step)
      end

      # Les élèves inscrits dans la période, puis ce qu'ils ont fait ensuite (n'importe quand) ; nil partout sans inscrit.
      # Une seule requête, un SELECT par marche : chacun est une semi-jointure sur les inscrits.
      def cohort_counts(binds, school_id, classroom_id)
        selects = STEPS.drop(1).map { |step| "SELECT '#{step}' AS step, COUNT(*) AS n FROM s WHERE #{predicate(step)}" }
        counts = Sql.rows("WITH #{signups_cte(school_id, classroom_id)} #{selects.join(' UNION ALL ')}", binds).to_h { [ it["step"].to_sym, it["n"] ] }
        return STEPS.drop(1).index_with { nil } if counts[:signups].zero?

        counts
      end
    end
  end
end

# 🔌 INFRA · Queries::Analytics::CockpitQuery
# Rôle : leviers du Cockpit de l'équipe (lecture seule) depuis l'agrégat par élève, l'agrégat hebdomadaire et les cumuls quotidiens ; une requête par méthode
# ADR  : XXXX (événements d'usage v2) §4.3.5 · UDR : XXXX (cockpit de l'équipe) § Cockpit
module Queries
  module Analytics
    # Mêmes méthodes et arguments que Ports::Analytics::CockpitReadPort. Aucune lecture du journal brut.
    class CockpitQuery
      MIN_LEARNERS = Entities::Analytics::CockpitRules::ACTIVE_CLASS_MIN_LEARNERS
      DAYS = Entities::Analytics::SchoolWeek::DAYS_IN_WEEK
      WEEK_OF = "date_trunc('week', signed_up_on)::date".freeze
      RETAINED = <<~SQL.squish.freeze
        COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM analytics_weekly_actives wa WHERE wa.user_id = analytics_student_facts.user_id
                                         AND wa.role = 'student' AND wa.week_start = (#{WEEK_OF}) + 7))
      SQL
      private_constant :WEEK_OF, :RETAINED

      def activation(weeks:)
        rows = signups_by_week(weeks, "COUNT(*) FILTER (WHERE activated)")
        by_week = rows.to_h { |monday, signups, activated| [ monday, { signups:, activated: } ] }
        weeks.to_h { |week| [ week.monday, by_week.fetch(week.monday, { signups: 0, activated: 0 }) ] }
      end

      # La cohorte de la semaine T est celle des inscrits de T-1 ; « retenu » : une ligne d'actif élève en T.
      def retention(weeks:)
        rows = signups_by_week(weeks.map(&:previous), RETAINED)
        by_week = rows.to_h { |monday, cohort, retained| [ monday + DAYS, { cohort:, retained: } ] }
        weeks.to_h { |week| [ week.monday, by_week.fetch(week.monday, { cohort: 0, retained: 0 }) ] }
      end

      def active_classes(weeks:)
        classes = Orm::AnalyticsWeeklyActive.where(role: "student", week_start: weeks.map(&:monday)).where.not(classroom_id: nil)
                                            .group(:week_start, :classroom_id).having("COUNT(DISTINCT user_id) >= ?", MIN_LEARNERS).count
        counts = classes.keys.map(&:first).tally
        weeks.to_h { |week| [ week.monday, counts.fetch(week.monday, 0) ] }
      end

      def inflow(week:)
        totals = Orm::AnalyticsDailyCount.where(day: week.monday..week.sunday, name: %w[signup_completed card_activated]).group(:name, :source).sum(:events)
        sources = totals.filter_map { |(name, source), count| { source: source || Entities::Analytics::Source::DIRECT, count: } if name == "signup_completed" }
        { sources: sources.sort_by { |row| [ -row[:count], row[:source] ] },
          cards_activated: totals.sum { |(name, _source), count| name == "card_activated" ? count : 0 } }
      end

      private

      # [lundi de la semaine d'inscription, inscrits, `extra`] pour les élèves inscrits du premier lundi au dernier dimanche de `weeks`.
      def signups_by_week(weeks, extra)
        Orm::AnalyticsStudentFact.where(signed_up_on: weeks.first.monday..weeks.last.sunday).group(Arel.sql(WEEK_OF))
                                 .pluck(Arel.sql(WEEK_OF), Arel.sql("COUNT(*)"), Arel.sql(extra))
      end
    end
  end
end

# 🔌 INFRA · Queries::Analytics::RollupWeeklyActives
# Rôle : agrège les semaines scolaires du journal dans analytics_weekly_actives (élèves apprenants, enseignants actifs) ; rejouable
# ADR  : XXXX (événements d'usage v2) §4.3.5
module Queries
  module Analytics
    class RollupWeeklyActives
      LEARNER = Entities::Analytics::CockpitRules::LEARNER_EVENT
      TEACHER = Entities::Analytics::CockpitRules::TEACHER_ACTIVITY

      # Rejoue `weeks` ([Entities::Analytics::SchoolWeek]) : les lignes de ces semaines sont supprimées puis réécrites, en une transaction.
      # Une semaine rejouée après un changement de règle se recalcule sans toucher au journal. → lignes écrites.
      def call(weeks:)
        connection = Orm::AnalyticsWeeklyActive.connection
        connection.transaction do
          Orm::AnalyticsWeeklyActive.where(week_start: weeks.map(&:monday)).delete_all
          weeks.sum do |week|
            connection.exec_update(Orm::AnalyticsEvent.sanitize_sql_array([ INSERT, { monday: week.monday, sunday: week.sunday,
                                                                                         learner: LEARNER, teacher: TEACHER } ]))
          end
        end
      end

      # Du lundi de `from` à la semaine de `through`, toutes les semaines.
      def weeks_between(from:, through:)
        first = Entities::Analytics::SchoolWeek.containing(from)
        last = Entities::Analytics::SchoolWeek.containing(through)
        (first.monday..last.monday).step(7).map { |monday| Entities::Analytics::SchoolWeek.new(monday:) }
      end

      INSERT = <<~SQL.freeze
        INSERT INTO analytics_weekly_actives (week_start, user_id, role, school_id, classroom_id)
        SELECT DISTINCT CAST(:monday AS date), user_id, role, school_id, classroom_id
        FROM analytics_events
        WHERE occurred_on BETWEEN CAST(:monday AS date) AND CAST(:sunday AS date) AND user_id IS NOT NULL
          AND ((role = 'student' AND name = :learner) OR (role = 'teacher' AND name IN (:teacher)))
      SQL
    end
  end
end

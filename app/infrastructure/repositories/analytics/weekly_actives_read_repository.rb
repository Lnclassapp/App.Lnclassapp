# 🔌 INFRA · Repositories::Analytics::WeeklyActivesReadRepository
# Rôle : adaptateur unique de WeeklyActivesReadPort ; lit analytics_weekly_actives, jamais le journal brut
# ADR  : XXXX (événements d'usage v2) §4.3.5
module Repositories
  module Analytics
    class WeeklyActivesReadRepository
      include Ports::Analytics::WeeklyActivesReadPort

      def learners(week:, school_id: nil) = count(role: "student", week:, school_id:)

      def teachers(week:, school_id: nil) = count(role: "teacher", week:, school_id:)

      def series(role:, weeks:)
        mondays = weeks.map(&:monday)
        counts = Orm::AnalyticsWeeklyActive.where(role: role.to_s, week_start: mondays).group(:week_start).distinct.count(:user_id)
        mondays.index_with { |monday| counts.fetch(monday, 0) }
      end

      def rolled_up_at
        last = Orm::AnalyticsDailyCount.maximum(:day)
        last && (last + 1).to_time(:utc)
      end

      private

      def count(role:, week:, school_id:)
        scope = Orm::AnalyticsWeeklyActive.where(role:, week_start: week.monday)
        scope = scope.where(school_id:) if school_id
        scope.distinct.count(:user_id)
      end
    end
  end
end

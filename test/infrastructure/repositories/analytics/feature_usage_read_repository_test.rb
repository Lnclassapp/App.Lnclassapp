require "test_helper"

module Repositories
  module Analytics
    # L'adaptateur du port gelé FeatureUsageReadPort : il répond dans la forme du port et délègue la lecture à la requête.
    class FeatureUsageReadRepositoryTest < ActiveSupport::TestCase
      WEEK = Entities::Analytics::SchoolWeek.new(monday: Date.new(2026, 11, 30))

      test "it implements the frozen port" do
        assert_includes FeatureUsageReadRepository.ancestors, Ports::Analytics::FeatureUsageReadPort
      end

      test "with an empty journal every feature and every door is answered with no data" do
        repository = FeatureUsageReadRepository.new

        assert_equal Entities::Analytics::Feature::ALL.index_with { { users: 0, base: 0, active_days: nil } },
                     repository.adoption(segment: :students, from: WEEK.monday - 23, to: WEEK.sunday)
        assert_equal Entities::Analytics::Feature::ALL.index_with { nil }, repository.retention_s4(segment: :teachers, week: WEEK)
        assert_equal Entities::Analytics::Door::ALL.index_with { 0 }, repository.interest(from: WEEK.monday - 23, to: WEEK.sunday)
      end

      test "it answers what the query reads" do
        Orm::AnalyticsWeeklyActive.create!(week_start: WEEK.monday, user_id: 1, role: "student")
        log_event("exercise_started", at: WEEK.monday, user_id: 1)

        assert_equal({ users: 1, base: 1, active_days: 1.0 }, FeatureUsageReadRepository.new.adoption(segment: :students, from: WEEK.monday - 23, to: WEEK.sunday)[:practice])
      end
    end
  end
end

require "test_helper"

module Analytics
  # Cockpit « Activité », Lot A : le cumul nocturne écrit aussi l'activité (rattrapage propre à la table).
  class RollupDailyCountsJobActivityTest < ActiveSupport::TestCase
    DAY = Date.new(2026, 3, 5)

    test "without argument, the job catches up the activity table through yesterday" do
      log_signup(1, at: DAY - 1, role: "teacher", school_id: 5)
      log_active_day(2, on: DAY - 1, school_id: 5)

      travel_to Time.utc(2026, 3, 6, 1, 10) do
        RollupDailyCountsJob.perform_now
      end

      assert_equal [ DAY - 1, DAY ], Orm::AnalyticsDailyActive.distinct.order(:day).pluck(:day)
      assert_equal 1, Orm::AnalyticsDailyActive.find_by!(day: DAY - 1, role: "student", all_schools: true).dau
      assert_equal 1, Orm::AnalyticsTeacherFact.count
    end

    test "with a day, only that day is written, and replaying changes nothing" do
      log_active_day(2, on: DAY, school_id: 5)

      RollupDailyCountsJob.perform_now(DAY)
      first = Orm::AnalyticsDailyActive.order(:id).pluck(:day, :role, :dau)
      RollupDailyCountsJob.perform_now(DAY)

      assert_equal [ DAY ], Orm::AnalyticsDailyActive.distinct.pluck(:day)
      assert_equal first, Orm::AnalyticsDailyActive.order(:id).pluck(:day, :role, :dau)
    end
  end
end

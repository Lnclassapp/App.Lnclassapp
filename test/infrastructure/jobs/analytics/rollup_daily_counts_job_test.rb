require "test_helper"

module Analytics
  # L'agrégat quotidien est rejouable : le rejouer ne double rien ; le rattrapage reprend au dernier jour agrégé.
  class RollupDailyCountsJobTest < ActiveSupport::TestCase
    DAY = Date.new(2026, 3, 5)

    def seed
      log_event("signup_completed", at: DAY, user_id: 1, school_id: 5, classroom_id: 7, dedup_key: "user:1", properties: { source: "whatsapp" })
      log_event("signup_completed", at: DAY, user_id: 2, school_id: 5, classroom_id: 7, dedup_key: "user:2", properties: { source: "whatsapp" })
      log_event("exercise_completed", at: DAY, user_id: 1, school_id: 5, classroom_id: 7, dedup_key: "done:1")
      log_event("exercise_completed", at: DAY, user_id: 1, school_id: 5, classroom_id: 7, dedup_key: "done:2")
      log_event("visit_landed", at: DAY, role: nil)
      log_event("visit_landed", at: DAY + 1, role: nil)
    end

    def counts = Orm::AnalyticsDailyCount.order(:day, :name).pluck(:day, :name, :role, :school_id, :classroom_id, :source, :events, :users)

    test "a day is grouped by name, role, school, class and source with events and distinct users" do
      seed

      RollupDailyCountsJob.perform_now(DAY)

      assert_equal [ [ DAY, "exercise_completed", "student", 5, 7, nil, 2, 1 ],
                     [ DAY, "signup_completed", "student", 5, 7, "whatsapp", 2, 2 ],
                     [ DAY, "visit_landed", nil, nil, nil, nil, 1, 0 ] ], counts
    end

    test "replaying a day replaces its rows and doubles nothing" do
      seed
      RollupDailyCountsJob.perform_now(DAY)
      first = counts

      RollupDailyCountsJob.perform_now(DAY)
      RollupDailyCountsJob.perform_now(DAY.to_s)

      assert_equal first, counts
    end

    test "without argument the job catches up from the last rolled day to yesterday" do
      seed
      log_event("visit_landed", at: DAY + 3, role: nil)
      RollupDailyCountsJob.perform_now(DAY)
      log_event("visit_landed", at: DAY, role: nil) # arrivée tardive sur le dernier jour agrégé : reprise

      travel_to Time.utc(2026, 3, 9, 1, 10) do
        assert_equal (DAY..Date.new(2026, 3, 8)).to_a, RollupDailyCountsJob.perform_now
      end

      assert_equal [ DAY, DAY + 1, DAY + 3 ], Orm::AnalyticsDailyCount.where(name: "visit_landed").order(:day).pluck(:day)
      assert_equal 2, Orm::AnalyticsDailyCount.find_by(name: "visit_landed", day: DAY).events
    end

    test "a failure on the second day surfaces and keeps the first day written" do
      seed
      rollup = Queries::Analytics::RollupDailyCounts.new
      real = rollup.method(:call)
      rollup.define_singleton_method(:call) { |day:| day == DAY + 1 ? raise(ActiveRecord::StatementInvalid, "boom") : real.call(day:) }

      Queries::Analytics::RollupDailyCounts.define_singleton_method(:new) { rollup }
      travel_to Time.utc(2026, 3, 7, 1, 10) do
        assert_raises(ActiveRecord::StatementInvalid) { RollupDailyCountsJob.perform_now(nil) }
      end

      assert_equal [ DAY ], Orm::AnalyticsDailyCount.distinct.pluck(:day)
    ensure
      Queries::Analytics::RollupDailyCounts.singleton_class.send(:remove_method, :new)
    end

    test "with no event at all the catch-up rolls nothing" do
      assert_equal [], RollupDailyCountsJob.perform_now
    end

    test "the night job also rolls the current and the previous school week into the weekly aggregate" do
      log_event("exercise_completed", at: Date.new(2026, 3, 3), user_id: 1)
      log_event("exercise_completed", at: Date.new(2026, 3, 9), user_id: 2)
      log_event("exercise_completed", at: Date.new(2026, 2, 24), user_id: 3)

      travel_to Time.utc(2026, 3, 10, 1, 10) do
        RollupDailyCountsJob.perform_now
      end

      assert_equal [ [ Date.new(2026, 3, 2), 1 ], [ Date.new(2026, 3, 9), 2 ] ],
                   Orm::AnalyticsWeeklyActive.order(:week_start).pluck(:week_start, :user_id)
    end

    test "replaying one day rolls the week of that day" do
      log_event("exercise_completed", at: Date.new(2026, 3, 3), user_id: 1)

      RollupDailyCountsJob.perform_now(Date.new(2026, 3, 3))

      assert_equal [ [ Date.new(2026, 3, 2), 1 ] ], Orm::AnalyticsWeeklyActive.pluck(:week_start, :user_id)
    end

    test "the job runs every night at 1:10am on the default queue" do
      task = Rails.application.config_for(:recurring, env: "production").fetch(:rollup_daily_counts)

      assert_equal({ class: "Analytics::RollupDailyCountsJob", queue: "default", schedule: "every day at 1:10am" }, task)
    end
  end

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

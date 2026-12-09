require "test_helper"
require "rake"

# Pilotage produit, Lot 0 : `bin/rails analytics:rollup_weekly[from]` recalcule tout l'historique hebdomadaire, rejouable.
class RollupWeeklyTaskTest < ActiveSupport::TestCase
  setup do
    Rails.application.load_tasks unless Rake::Task.task_defined?("analytics:rollup_weekly") && Rake::Task.task_defined?("analytics:rollup_daily")
    travel_to Time.utc(2026, 12, 9, 12)
  end

  def run_task(*args)
    task = Rake::Task["analytics:rollup_weekly"]
    task.reenable
    capture_io { task.invoke(*args) }.first
  end

  test "an empty journal rolls nothing and says so" do
    assert_match(/Journal vide/, run_task)
    assert_equal 0, Orm::AnalyticsWeeklyActive.count
  end

  test "without argument it starts at the first event, with a date at that date, and a replay doubles nothing" do
    log_event("exercise_completed", at: Date.new(2026, 11, 3), user_id: 1)
    log_event("exercise_completed", at: Date.new(2026, 12, 8), user_id: 1)

    assert_match(/6 semaine\(s\) agrégées, du 2026-11-02 au 2026-12-07/, run_task)
    run_task

    assert_equal [ Date.new(2026, 11, 2), Date.new(2026, 12, 7) ], Orm::AnalyticsWeeklyActive.order(:week_start).pluck(:week_start)
    assert_match(/2 semaine\(s\)/, run_task("2026-12-01"))
  end

  def run_daily(*args)
    Rake::Task["analytics:rollup_daily"].reenable
    capture_io { Rake::Task["analytics:rollup_daily"].invoke(*args) }.first
  end

  test "rollup_daily replays every day of the journal up to yesterday, nothing on an empty journal, and doubles nothing" do
    assert_match(/Rien à agréger/, run_daily)

    log_event("exercise_completed", at: Date.new(2026, 12, 6), user_id: 1)
    log_event("exercise_completed", at: Date.new(2026, 12, 8), user_id: 1)

    assert_match(/3 jour\(s\) agrégés, du 2026-12-06 au 2026-12-08/, run_daily)
    run_daily

    assert_equal [ Date.new(2026, 12, 6), Date.new(2026, 12, 8) ], Orm::AnalyticsDailyCount.order(:day).pluck(:day)
    assert_match(/2 jour\(s\)/, run_daily("2026-12-07"))
    assert_match(/Rien à agréger/, run_daily("2026-12-09"))
  end
end

require "test_helper"

module Analytics
  class PurgePresencesJobTest < ActiveJob::TestCase
    test "erases rows older than 90 days and keeps the others" do
      travel_to Time.utc(2026, 12, 10, 4)
      user = create_student
      today = Time.current.utc.to_date
      old = Orm::AnalyticsDailyPresence.create!(user_id: user.id, day: today - 91, seconds: 60, last_beat_at: Time.current)
      edge = Orm::AnalyticsDailyPresence.create!(user_id: user.id, day: today - 90, seconds: 60, last_beat_at: Time.current)
      kept = Orm::AnalyticsDailyPresence.create!(user_id: user.id, day: today - 89, seconds: 60, last_beat_at: Time.current)
      fresh = Orm::AnalyticsDailyPresence.create!(user_id: user.id, day: today, seconds: 60, last_beat_at: Time.current)

      assert_equal 1, PurgePresencesJob.perform_now

      assert_not Orm::AnalyticsDailyPresence.exists?(old.id)
      assert Orm::AnalyticsDailyPresence.exists?(edge.id)
      assert Orm::AnalyticsDailyPresence.exists?(kept.id)
      assert Orm::AnalyticsDailyPresence.exists?(fresh.id)
    end
  end
end

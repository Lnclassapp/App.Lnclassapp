require "test_helper"

module Repositories
  module Analytics
    # ADR « temps passé et suivi des entretiens » §4 : 60 s par battement, écart de 50 s, plafond de 86 400 s, une ligne par jour.
    class PresenceRepositoryTest < ActiveSupport::TestCase
      DAY = Date.new(2026, 12, 10)
      T0 = Time.utc(2026, 12, 10, 9, 0, 0)

      setup { @u1, @u2 = create_student, create_student }

      def repo = PresenceRepository.new
      def row(user_id = @u1.id) = Orm::AnalyticsDailyPresence.find_by!(user_id:, day: DAY)

      test "the first beat of the day creates the row with 60 s" do
        assert repo.add_beat(user_id: @u1.id, day: DAY, at: T0)
        assert_equal 60, row.seconds
        assert_equal T0, row.last_beat_at
      end

      test "a second beat 60 s later adds 60 s" do
        repo.add_beat(user_id: @u1.id, day: DAY, at: T0)
        assert repo.add_beat(user_id: @u1.id, day: DAY, at: T0 + 60)
        assert_equal 120, row.seconds
      end

      test "a beat less than 50 s after the last counted one adds nothing" do
        repo.add_beat(user_id: @u1.id, day: DAY, at: T0)
        refute repo.add_beat(user_id: @u1.id, day: DAY, at: T0 + 49)
        assert_equal 60, row.seconds
        assert_equal T0, row.last_beat_at
      end

      test "a beat exactly 50 s after counts" do
        repo.add_beat(user_id: @u1.id, day: DAY, at: T0)
        assert repo.add_beat(user_id: @u1.id, day: DAY, at: T0 + 50)
      end

      test "the total stops at 86 400 s" do
        Orm::AnalyticsDailyPresence.create!(user_id: @u1.id, day: DAY, seconds: 86_400, last_beat_at: T0)
        refute repo.add_beat(user_id: @u1.id, day: DAY, at: T0 + 120)
        assert_equal 86_400, row.seconds
      end

      test "one row per user and per day" do
        repo.add_beat(user_id: @u1.id, day: DAY, at: T0)
        repo.add_beat(user_id: @u2.id, day: DAY, at: T0)
        repo.add_beat(user_id: @u1.id, day: DAY + 1, at: T0 + 86_400)
        assert_equal 3, Orm::AnalyticsDailyPresence.count
      end
    end
  end
end

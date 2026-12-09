require "test_helper"

module Entities
  module Classroom
    class StudyRoomRetentionTest < ActiveSupport::TestCase
      test "the cutoff is the first of September of the school year in progress" do
        assert_equal Time.utc(2026, 9, 1), StudyRoomRetention.cutoff(Time.utc(2026, 12, 8, 15, 30))
        assert_equal Time.utc(2026, 9, 1), StudyRoomRetention.cutoff(Time.utc(2027, 8, 31, 23, 59, 59))
        assert_equal Time.utc(2027, 9, 1), StudyRoomRetention.cutoff(Time.utc(2027, 9, 1))
      end

      test "a session is kept until the end of its school year and dropped from the first of September" do
        ends = Time.utc(2027, 6, 20, 10)

        assert_not StudyRoomRetention.expired?(ends, Time.utc(2027, 8, 31, 23, 59, 59))
        assert StudyRoomRetention.expired?(ends, Time.utc(2027, 9, 1))
      end
    end
  end
end

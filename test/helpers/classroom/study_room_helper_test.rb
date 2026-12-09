require "test_helper"

module Classroom
  class StudyRoomHelperTest < ActionView::TestCase
    include StudyRoomHelper

    test "the time of a row is the hour today, yesterday, then the date" do
      travel_to Time.zone.local(2026, 12, 8, 15, 0) do
        assert_equal "09:30", study_room_time(Time.zone.local(2026, 12, 8, 9, 30))
        assert_equal I18n.t("study_rooms.yesterday"), study_room_time(Time.zone.local(2026, 12, 7, 23, 0))
        assert_equal "01/12", study_room_time(Time.zone.local(2026, 12, 1, 9, 0))
      end
    end

    test "points are written with a comma and no useless zero" do
      assert_equal [ "6,5", "10", "0", "13,33" ], [ 6.5, 10.0, 0.0, 13.333 ].map { study_room_number(it) }
    end
  end
end

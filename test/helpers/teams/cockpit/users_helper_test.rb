require "test_helper"

class Teams::Cockpit::UsersHelperTest < ActionView::TestCase
  include Teams::Cockpit::UsersHelper

  TODAY = Date.new(2026, 12, 10)

  def usage(**attributes)
    Entities::Analytics::UserUsage.new(**{ public_id: "U1", user_id: 1, first_name: "A", last_name: "B", role: "student", contact: nil, school_name: nil,
                                           classroom_name: nil, other_schools_count: 0, signed_up_on: TODAY, last_active_on: nil,
                                           last_active_beyond_window: false, active_days_30: 0, exercises_completed: 0, seconds_7: nil,
                                           seconds_30: nil, app: nil, origin_source: nil, origin_campaign: nil, interview_state: :none }.merge(attributes))
  end

  test "the number is grouped by two digits, a dash without one" do
    assert_equal "07 01 02 03 04", user_phone("0701020304")
    assert_equal "—", user_phone(nil)
    assert_equal "+2250701020304", user_tel("0701020304")
  end

  test "the subtitle without a school keeps the role and the sign-up date only" do
    assert_not_includes user_subtitle(usage, TODAY), "Lycée"
    assert_equal 2, user_subtitle(usage, TODAY).split(" · ").size
  end

  test "durations" do
    assert_equal "0 min", user_duration(0)
    assert_equal "45 min", user_duration(2700)
    assert_equal "1 h 30", user_duration(5400)
    assert_equal "1 h 05", user_duration(3900)
    assert_equal "12 h", user_duration(43_200)
    assert_equal "—", user_duration(nil)
  end

  test "last active day" do
    assert_equal "aujourd'hui", user_last_active(usage(last_active_on: TODAY), TODAY)
    assert_equal "hier", user_last_active(usage(last_active_on: TODAY - 1), TODAY)
    assert_equal "3 déc.", user_last_active(usage(last_active_on: TODAY - 7), TODAY)
    assert_equal "plus de 90 j", user_last_active(usage(last_active_on: TODAY - 120, last_active_beyond_window: true), TODAY)
    assert_equal "—", user_last_active(usage, TODAY)
  end

  test "sign-up date carries the year when it is not the current one" do
    assert_equal "1 déc.", user_signed_up(Date.new(2026, 12, 1), TODAY)
    assert_equal "1 déc. 2025", user_signed_up(Date.new(2025, 12, 1), TODAY)
  end

  test "place, app and origin" do
    assert_equal "Lycée X · 3ème A", user_place(usage(school_name: "Lycée X", classroom_name: "3ème A"))
    assert_equal "Lycée X + 1", user_place(usage(role: "teacher", school_name: "Lycée X", other_schools_count: 1))
    assert_equal "Lycée X", user_place(usage(role: "school_admin", school_name: "Lycée X"))
    assert_equal "—", user_place(usage)
    assert_equal "Android", user_app(usage(app: :android))
    assert_equal "Installée", user_app(usage(app: :pwa))
    assert_equal "—", user_app(usage)
  end
end

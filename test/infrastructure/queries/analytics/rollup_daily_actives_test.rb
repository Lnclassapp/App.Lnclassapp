require "test_helper"

module Queries
  module Analytics
    # Cockpit « Activité », Lot A : DAU, WAU, MAU, séries horaires et faits enseignants écrits par le cumul nocturne.
    class RollupDailyActivesTest < ActiveSupport::TestCase
      D1 = Date.new(2026, 11, 1)

      def roll(day) = RollupDailyActives.new.call(day:)
      def all_row(day, role) = Orm::AnalyticsDailyActive.find_by(day:, role:, all_schools: true)

      test "DAU, WAU and MAU of a student active on days 1, 5 and 20, and of a teacher active on day 20" do
        [ 1, 5, 20 ].each { |n| log_active_day(1, on: D1 + (n - 1), school_id: 5) }
        log_active_day(2, on: D1 + 19, role: "teacher", school_id: 5)
        log_active_day(3, on: D1 + 9, school_id: 5)

        roll(D1 + 5)
        roll(D1 + 19)

        assert_equal [ 0, 1, 1 ], all_row(D1 + 5, "student").then { [ it.dau, it.wau, it.mau ] }
        assert_nil all_row(D1 + 5, "teacher")
        assert_equal [ 1, 1, 2 ], all_row(D1 + 19, "student").then { [ it.dau, it.wau, it.mau ] }
        assert_equal [ 1, 1, 1 ], all_row(D1 + 19, "teacher").then { [ it.dau, it.wau, it.mau ] }
      end

      test "the all-schools line counts a user who moved between schools A and B once; each school keeps its own count" do
        log_active_day(1, on: D1, school_id: 5)
        log_active_day(1, on: D1 + 1, school_id: 6)
        log_active_day(2, on: D1 + 1, school_id: 6)

        roll(D1 + 1)

        assert_equal 2, all_row(D1 + 1, "student").mau
        by_school = Orm::AnalyticsDailyActive.where(day: D1 + 1, all_schools: false).order(:school_id).pluck(:school_id, :dau, :mau)
        assert_equal [ [ 5, 0, 1 ], [ 6, 2, 2 ] ], by_school
      end

      test "a user without school gets a line with a NULL school, distinct from the all-schools line" do
        log_active_day(1, on: D1)

        roll(D1)

        assert_equal [ [ nil, false ], [ nil, true ] ], Orm::AnalyticsDailyActive.order(:all_schools).pluck(:school_id, :all_schools)
      end

      test "hourly series are cumulative at the end of each hour: 9:10 and 15:40" do
        log_event("active_day", at: Time.utc(2026, 11, 1, 9, 10), user_id: 1, dedup_key: "a1")
        log_event("active_day", at: Time.utc(2026, 11, 1, 15, 40), user_id: 2, dedup_key: "a2")
        log_event("signup_completed", at: Time.utc(2026, 11, 1, 9, 30), user_id: 1, dedup_key: "user:1")
        log_event("exercise_completed", at: Time.utc(2026, 11, 1, 15, 50), user_id: 2, dedup_key: "e1")

        roll(D1)

        row = all_row(D1, "student")
        assert_equal 24, row.actives_by_hour.size
        assert_equal [ 0, 1, 2, 2 ], row.actives_by_hour.values_at(8, 9, 15, 23)
        assert_equal [ 0, 1, 1 ], row.signups_by_hour.values_at(8, 9, 23)
        assert_equal [ 0, 0, 1 ], row.exercises_by_hour.values_at(8, 14, 15)
        assert_equal row.dau, row.actives_by_hour.last
      end

      test "replaying a day gives identical rows and doubles nothing" do
        log_active_day(1, on: D1, school_id: 5)
        log_active_day(2, on: D1, role: "teacher", school_id: 5)
        roll(D1)
        first = Orm::AnalyticsDailyActive.order(:role, :school_id, :all_schools).pluck(:day, :role, :school_id, :all_schools, :dau, :wau, :mau, :actives_by_hour)

        assert_equal first.size, roll(D1)

        assert_equal first, Orm::AnalyticsDailyActive.order(:role, :school_id, :all_schools).pluck(:day, :role, :school_id, :all_schools, :dau, :wau, :mau, :actives_by_hour)
      end

      test "a school admin is active through any fact; a teacher login alone is not" do
        log_event("announcement_published", at: D1, user_id: 7, role: "school_admin", school_id: 5)
        log_event("login_succeeded", at: D1, user_id: 8, role: "teacher", school_id: 5)

        roll(D1)

        assert_equal 1, all_row(D1, "school_admin").dau
        assert_nil all_row(D1, "teacher")
      end

      test "teacher fact: first teacher signup, active offsets from followup_viewed, never from a student's events" do
        log_signup(10, at: D1, role: "teacher", school_id: 5)
        log_event("followup_viewed", at: D1 + 2, user_id: 10, role: "teacher", school_id: 5)
        log_event("login_succeeded", at: D1 + 3, user_id: 10, role: "teacher", school_id: 5)
        log_signup(11, at: D1)

        roll(D1 + 2)

        fact = Orm::AnalyticsTeacherFact.sole
        assert_equal [ 10, 5, D1, [ 2 ] ], [ fact.user_id, fact.school_id, fact.signed_up_on, fact.active_offsets ]
      end

      test "days_to_roll starts at the last rolled day, or at the first event, and is empty without events" do
        rollup = RollupDailyActives.new
        assert_empty rollup.days_to_roll(through: D1 + 3)

        log_active_day(1, on: D1)
        assert_equal (D1..D1 + 2).to_a, rollup.days_to_roll(through: D1 + 2)

        roll(D1 + 1)
        assert_equal [ D1 + 1, D1 + 2 ], rollup.days_to_roll(through: D1 + 2)
      end
    end
  end
end

require "test_helper"

module Queries
  module Analytics
    # Pilotage produit, Lot 0 : une ligne = un utilisateur actif une semaine scolaire (lundi 0 h à dimanche 24 h, Abidjan).
    class RollupWeeklyActivesTest < ActiveSupport::TestCase
      MONDAY = Date.new(2026, 11, 30)

      def week(monday = MONDAY) = Entities::Analytics::SchoolWeek.new(monday:)
      def rolled(monday = MONDAY) = Orm::AnalyticsWeeklyActive.where(week_start: monday)

      test "a learner with several exercises in the week counts once; sunday 23:59 belongs to the week, monday 00:00 to the next" do
        log_event("exercise_completed", at: Time.utc(2026, 11, 30, 0, 0), user_id: 1, school_id: 5, classroom_id: 9)
        log_event("exercise_completed", at: Time.utc(2026, 12, 6, 23, 59), user_id: 1, school_id: 5, classroom_id: 9)
        log_event("exercise_completed", at: Time.utc(2026, 12, 7, 0, 0), user_id: 2)

        RollupWeeklyActives.new.call(weeks: [ week, week(Date.new(2026, 12, 7)) ])

        assert_equal [ [ 1, "student", 5, 9 ] ], rolled.pluck(:user_id, :role, :school_id, :classroom_id)
        assert_equal [ 2 ], rolled(Date.new(2026, 12, 7)).pluck(:user_id)
      end

      test "a teacher is active through a reminder alone, a student through a reminder is not" do
        log_event("reminder_sent", at: Date.new(2026, 12, 3), user_id: 10, role: "teacher", school_id: 5)
        log_event("followup_viewed", at: Date.new(2026, 12, 3), user_id: 11, role: "teacher")
        log_event("active_day", at: Date.new(2026, 12, 3), user_id: 12, role: "teacher")
        log_event("login_succeeded", at: Date.new(2026, 12, 3), user_id: 13, role: "teacher")
        log_event("reminder_sent", at: Date.new(2026, 12, 3), user_id: 14, role: "student")
        log_event("active_day", at: Date.new(2026, 12, 3), user_id: 15, role: "student")

        RollupWeeklyActives.new.call(weeks: [ week ])

        assert_equal [ 10, 11, 12 ], rolled.where(role: "teacher").order(:user_id).pluck(:user_id)
        assert_empty rolled.where(role: "student")
      end

      test "replaying a week replaces its rows and leaves the other weeks" do
        log_event("exercise_completed", at: Date.new(2026, 12, 1), user_id: 1)
        Orm::AnalyticsWeeklyActive.create!(week_start: MONDAY, user_id: 99, role: "student")
        Orm::AnalyticsWeeklyActive.create!(week_start: Date.new(2026, 11, 23), user_id: 98, role: "student")

        written = RollupWeeklyActives.new.call(weeks: [ week ])
        RollupWeeklyActives.new.call(weeks: [ week ])

        assert_equal 1, written
        assert_equal [ 1 ], rolled.pluck(:user_id)
        assert_equal [ 98 ], rolled(Date.new(2026, 11, 23)).pluck(:user_id)
      end

      test "weeks_between lists every week from the one of `from` to the one of `through`" do
        weeks = RollupWeeklyActives.new.weeks_between(from: Date.new(2026, 11, 18), through: Date.new(2026, 12, 9))

        assert_equal [ "2026-11-16", "2026-11-23", "2026-11-30", "2026-12-07" ], weeks.map(&:to_param)
      end
    end
  end
end

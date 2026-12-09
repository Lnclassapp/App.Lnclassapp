require "test_helper"

module Repositories
  module Analytics
    # Port gelé pour les lots A à D du Cockpit : il lit l'agrégat, jamais le journal brut.
    class WeeklyActivesReadRepositoryTest < ActiveSupport::TestCase
      MONDAY = Date.new(2026, 11, 30)

      setup do
        @repository = WeeklyActivesReadRepository.new
        @week = Entities::Analytics::SchoolWeek.new(monday: MONDAY)
        add(1, "student", school_id: 5, classroom_id: 1)
        add(1, "student", school_id: 5, classroom_id: 2)
        add(2, "student", school_id: 6)
        add(3, "teacher", school_id: 5)
        add(1, "student", monday: Date.new(2026, 11, 23))
      end

      def add(user_id, role, monday: MONDAY, school_id: nil, classroom_id: nil)
        Orm::AnalyticsWeeklyActive.create!(week_start: monday, user_id:, role:, school_id:, classroom_id:)
      end

      test "learners and teachers count each user once, optionally of one school" do
        assert_equal 2, @repository.learners(week: @week)
        assert_equal 1, @repository.learners(week: @week, school_id: 5)
        assert_equal 1, @repository.teachers(week: @week)
        assert_equal 0, @repository.teachers(week: @week, school_id: 6)
      end

      test "series gives one key per requested week, zero when empty" do
        weeks = [ @week.previous, @week, @week.shift(1) ]

        assert_equal({ Date.new(2026, 11, 23) => 1, MONDAY => 2, Date.new(2026, 12, 7) => 0 }, @repository.series(role: :student, weeks:))
        assert_equal({ MONDAY => 1 }, @repository.series(role: :teacher, weeks: [ @week ]))
      end

      test "rolled_up_at is the day after the last daily count, nil without any" do
        assert_nil @repository.rolled_up_at

        Orm::AnalyticsDailyCount.create!(day: Date.new(2026, 12, 8), name: "active_day")

        assert_equal Time.utc(2026, 12, 9), @repository.rolled_up_at
      end
    end
  end
end

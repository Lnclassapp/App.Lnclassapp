require "test_helper"

module Entities
  module Analytics
    # PRD « Objectif » et « Semaine scolaire et vacances » : +5 % arrondi au supérieur, après 4 semaines mesurées hors vacances.
    class WeeklyGoalTest < ActiveSupport::TestCase
      Period = Data.define(:starts_on, :ends_on)

      MONDAY = Date.new(2026, 11, 30)

      def week(offset = 0) = SchoolWeek.new(monday: MONDAY).shift(offset)
      def calendar(*periods) = HolidayCalendar.new(periods)
      def series(values) = values.each_with_index.to_h { |value, index| [ week(index - values.size + 1).monday, value ] }
      def goal(values, calendar: calendar()) = WeeklyGoal.new(series: series(values), week: week, calendar:)

      test "the goal is 5 % above the last week outside holidays, rounded up: 120 gives 126" do
        assert_equal 126, goal([ 100, 110, 115, 120, 120 ]).target
      end

      test "the rounding is exact on integers, never off by a float error" do
        assert_equal 126, goal([ 100, 100, 100, 120, 120 ]).target
        assert_equal 105, goal([ 100, 100, 100, 100, 100 ]).target
        assert_equal 2, goal([ 1, 1, 1, 1, 2 ]).target
      end

      test "fewer than 4 measured weeks give no goal" do
        assert_nil goal([ 100, 110, 120 ]).target
        assert_nil goal([ 0, 0, 110, 120, 125 ]).target
      end

      test "holiday weeks are neither measured nor the comparison week" do
        holidays = calendar(Period.new(week(-1).monday, week(-1).sunday))
        result = goal([ 100, 100, 100, 100, 100, 999, 120 ], calendar: holidays)

        assert_equal week(-2), result.previous_week
        assert_equal 100, result.previous_value
        assert_equal 105, result.target
      end

      test "the missing count is the gap to the goal, never negative" do
        result = goal([ 100, 100, 100, 100, 100 ])

        assert_equal 5, result.missing(100)
        assert_equal 0, result.missing(130)
        assert_nil goal([ 1, 2 ]).missing(5)
      end

      test "the average growth is the mean weekly change over 8 weeks without holidays" do
        assert_in_delta 10.0, goal([ 100, 110, 121 ]).average_growth, 0.001
        assert_nil goal([ 100 ]).average_growth
        assert_nil goal([ 0, 0, 120 ]).average_growth
      end

      test "a holiday week is skipped by the growth: the change runs from the week before to the week after" do
        holidays = calendar(Period.new(week(-1).monday, week(-1).sunday))

        assert_in_delta 10.0, goal([ 100, 5, 110 ], calendar: holidays).average_growth, 0.001
      end
    end
  end
end

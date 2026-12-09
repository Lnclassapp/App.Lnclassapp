require "test_helper"

module Entities
  module Analytics
    # PRD « Semaine scolaire et vacances » : une semaine est de vacances si au moins 3 jours du lundi au vendredi le sont.
    class HolidayCalendarTest < ActiveSupport::TestCase
      Period = Data.define(:starts_on, :ends_on)

      def calendar = HolidayCalendar.new([ Period.new(Date.new(2026, 12, 21), Date.new(2027, 1, 3)) ])
      def week(date) = SchoolWeek.containing(date)

      test "holidays from monday 21 dec to sunday 3 jan make the weeks of 21 and 28 dec holiday weeks" do
        assert calendar.holiday_week?(week(Date.new(2026, 12, 21)))
        assert calendar.holiday_week?(week(Date.new(2026, 12, 28)))
        assert_not calendar.holiday_week?(week(Date.new(2026, 12, 14)))
        assert_not calendar.holiday_week?(week(Date.new(2027, 1, 4)))
      end

      test "three weekdays out of five are enough, two are not" do
        three = HolidayCalendar.new([ Period.new(Date.new(2026, 12, 9), Date.new(2026, 12, 11)) ])
        two = HolidayCalendar.new([ Period.new(Date.new(2026, 12, 10), Date.new(2026, 12, 11)) ])

        assert three.holiday_week?(week(Date.new(2026, 12, 7)))
        assert_not two.holiday_week?(week(Date.new(2026, 12, 7)))
      end

      test "the weekend does not count" do
        weekend = HolidayCalendar.new([ Period.new(Date.new(2026, 12, 4), Date.new(2026, 12, 13)) ])

        assert weekend.holiday_week?(week(Date.new(2026, 12, 7))), "mon to fri all covered"
        assert_not weekend.holiday_week?(week(Date.new(2026, 11, 30))), "only friday of that week is covered"
      end

      test "days of two periods add up" do
        split = HolidayCalendar.new([ Period.new(Date.new(2026, 12, 7), Date.new(2026, 12, 7)),
                                      Period.new(Date.new(2026, 12, 9), Date.new(2026, 12, 10)) ])

        assert split.holiday_week?(week(Date.new(2026, 12, 7)))
      end

      test "an empty calendar has no holiday week" do
        assert_not HolidayCalendar.new([]).holiday_week?(week(Date.new(2026, 12, 21)))
      end
    end
  end
end

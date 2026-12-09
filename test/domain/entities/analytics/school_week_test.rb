require "test_helper"

module Entities
  module Analytics
    # Pilotage produit, Lot 0 : la semaine scolaire est l'unité du Cockpit, lundi 0 h à dimanche 24 h, heure d'Abidjan.
    class SchoolWeekTest < ActiveSupport::TestCase
      test "any day of the week gives its monday, sunday night included" do
        monday = Date.new(2026, 11, 30)

        assert_equal monday, SchoolWeek.containing(Date.new(2026, 11, 30)).monday
        assert_equal monday, SchoolWeek.containing(Date.new(2026, 12, 6)).monday
        assert_equal Date.new(2026, 12, 7), SchoolWeek.containing(Date.new(2026, 12, 7)).monday
      end

      test "the last closed week is the one before the week of today, even on the first minute of a monday" do
        assert_equal Date.new(2026, 11, 30), SchoolWeek.last_closed(Date.new(2026, 12, 7)).monday
        assert_equal Date.new(2026, 11, 23), SchoolWeek.last_closed(Date.new(2026, 12, 6)).monday
      end

      test "previous, days and sunday" do
        week = SchoolWeek.containing(Date.new(2026, 12, 3))

        assert_equal Date.new(2026, 11, 23), week.previous.monday
        assert_equal (Date.new(2026, 11, 30)..Date.new(2026, 12, 6)).to_a, week.days
        assert_equal Date.new(2026, 12, 6), week.sunday
        assert_equal "2026-11-30", week.to_param
      end

      test "the label is the monday, in French" do
        assert_equal "Semaine du 30 nov.", SchoolWeek.containing(Date.new(2026, 12, 3)).label
        assert_equal "Semaine du 1 juin", SchoolWeek.containing(Date.new(2026, 6, 3)).label
      end

      test "a parameter is read as a closed monday of the last 12 weeks, otherwise the last closed week" do
        today = Date.new(2026, 12, 9)
        last = SchoolWeek.last_closed(today)

        assert_equal Date.new(2026, 11, 16), SchoolWeek.from_param("2026-11-16", today:).monday
        assert_equal last, SchoolWeek.from_param("2026-11-18", today:), "a wednesday is not a monday"
        assert_equal last, SchoolWeek.from_param("2026-12-07", today:), "the current week is not closed"
        assert_equal last, SchoolWeek.from_param("2020-01-06", today:)
        assert_equal last, SchoolWeek.from_param("nonsense", today:)
        assert_equal last, SchoolWeek.from_param(nil, today:)
      end

      test "recent lists the last closed weeks, oldest first" do
        weeks = SchoolWeek.recent(3, today: Date.new(2026, 12, 9))

        assert_equal [ Date.new(2026, 11, 16), Date.new(2026, 11, 23), Date.new(2026, 11, 30) ], weeks.map(&:monday)
      end
    end
  end
end

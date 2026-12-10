require "test_helper"

# UDR « cockpit, onglet Activité » § Actifs sur la période : libellés de période, variation en texte, points des courbes, aria-label.
module Teams
  module Cockpit
    class ActivityHelperTest < ActionView::TestCase
      include Teams::CockpitHelper

      NBSP = Teams::CockpitHelper::NBSP
      TODAY = Date.new(2026, 12, 10)
      Day = Ports::Analytics::ActivityReadPort::DayActives

      def period(preset, from: nil, to: nil) = Entities::Analytics::ActivityPeriod.from_params(period: preset, from:, to:, today: TODAY)

      test "a day is « 9 déc. » and an hour is « 14 h »" do
        assert_equal "9 déc.", activity_day_label(Date.new(2026, 12, 9))
        assert_equal "14 h", activity_hour_label(14)
      end

      test "a period is named by its preset, a free range by its two days" do
        assert_equal "30 derniers jours", activity_period_label(period("30d"))
        assert_equal "Aujourd'hui", activity_period_label(period("today"))
        assert_equal "du 1 déc. au 9 déc.", activity_period_label(period("custom", from: "2026-12-01", to: "2026-12-09"))
        assert_equal "du 1 déc. 2025 au 1 déc. 2026", activity_period_label(period("custom", from: "2025-12-01", to: "2026-12-01"))
      end

      test "the variation says the sign and the arrow in text, and a dash when there is nothing to compare" do
        assert_equal "↑ +12#{NBSP}%", activity_delta(112, 100)
        assert_equal "↓ −3#{NBSP}%", activity_delta(97, 100)
        assert_equal "→ 0#{NBSP}%", activity_delta(100, 100)
        assert_equal "—", activity_delta(5, nil)
        assert_equal "—", activity_delta(5, 0)
        assert_equal "—", activity_delta(nil, 5)
      end

      test "a ratio has one decimal and a comma, a dash when absent; an average rounds to the unit" do
        assert_equal "18,4#{NBSP}%", activity_ratio(18.43)
        assert_equal "—", activity_ratio(nil)
        assert_equal "1#{NBSP}210", activity_average(1209.6)
        assert_equal "—", activity_average(nil)
      end

      test "the curve scale tops at a round number above the highest value and draws four steps" do
        assert_equal 10, activity_curve_max([ Day.new(day: TODAY, dau: 3, wau: 7, mau: 9) ], nil)
        assert_equal 10, activity_curve_max([], nil)
        assert_equal 60, activity_curve_max([ Day.new(day: TODAY, dau: 3, wau: 7, mau: 9) ], 56)
        assert_equal 1500, activity_curve_max([ Day.new(day: TODAY, dau: 1, wau: 1, mau: 1480) ], nil)
        assert_equal [ [ 10, 20 ], [ 7, 80 ], [ 3, 140 ], [ 0, 200 ] ], activity_gridlines(10)
      end

      test "a missing day cuts the line in two polylines, and a series of one point is a single point" do
        days = (TODAY - 4..TODAY - 1).to_a
        series = [ Day.new(day: days[0], dau: 5, wau: 5, mau: 5), Day.new(day: days[1], dau: 10, wau: 10, mau: 10),
                   Day.new(day: days[3], dau: 0, wau: 0, mau: 0) ]

        segments = activity_curve_segments(days, series, :dau, 10)

        assert_equal [ "40,110 237,20", "630,200" ], segments
        assert_equal [], activity_curve_segments(days, [], :dau, 10)
      end

      test "the day in progress is a point on the DAU curve at the last day" do
        days = (TODAY - 2..TODAY).to_a

        assert_equal({ x: 630, y: 110 }, activity_live_point(days, 5, 10))
        assert_nil activity_live_point(days, nil, 10)
      end

      test "the axis names the first, the middle and the last day" do
        days = (TODAY - 4..TODAY).to_a

        assert_equal [ [ 40, "6 déc." ], [ 335, "8 déc." ], [ 630, "10 déc." ] ], activity_axis_labels(days)
      end

      test "the aria-label tells each series from its first to its last value" do
        series = [ Day.new(day: TODAY - 2, dau: 1210, wau: 3000, mau: 5000), Day.new(day: TODAY - 1, dau: 1480, wau: 3100, mau: 5200) ]

        label = activity_curve_label(series, 30)

        assert_includes label, "DAU sur 30 jours, de 1#{NBSP}210 à 1#{NBSP}480"
        assert_includes label, "WAU de 3#{NBSP}000 à 3#{NBSP}100"
        assert_includes label, "MAU de 5#{NBSP}000 à 5#{NBSP}200"
      end
    end
  end
end

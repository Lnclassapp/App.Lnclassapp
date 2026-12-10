require "test_helper"

module Entities
  module Analytics
    # Pilotage produit, vague 2, Lot H : le pouls de la semaine de l'accueil de l'équipe, la semaine en cours jusqu'à aujourd'hui contre S-1.
    class WeekPulseTest < ActiveSupport::TestCase
      TUESDAY = Date.new(2026, 12, 8)

      test "on a Tuesday the current period runs from Monday to Tuesday and the previous one covers the same two days a week earlier" do
        pulse = WeekPulse.new(today: TUESDAY)

        assert_equal Date.new(2026, 12, 7)..TUESDAY, pulse.current
        assert_equal Date.new(2026, 11, 30)..Date.new(2026, 12, 1), pulse.previous
        assert_equal 2, pulse.days
      end

      test "on a Monday the period is one day long, on a Sunday the whole week" do
        assert_equal 1, WeekPulse.new(today: Date.new(2026, 12, 7)).days
        sunday = WeekPulse.new(today: Date.new(2026, 12, 13))

        assert_equal 7, sunday.days
        assert_equal Date.new(2026, 12, 7), sunday.current.begin
        assert_equal Date.new(2026, 12, 6), sunday.previous.end
      end

      test "the change is a whole percentage, positive or negative" do
        pulse = WeekPulse.new(today: TUESDAY)

        assert_equal 4, pulse.change(1_107, 1_065)
        assert_equal(-50, pulse.change(50, 100))
        assert_equal 0, pulse.change(100, 100)
        assert_equal(-100, pulse.change(nil, 100))
      end

      test "the change is nil without data a week earlier, never a percentage of zero" do
        pulse = WeekPulse.new(today: TUESDAY)

        assert_nil pulse.change(10, nil)
        assert_nil pulse.change(10, 0)
        assert_nil pulse.change(nil, nil)
      end
    end
  end
end

require "test_helper"

module Entities
  module Analytics
    # Pilotage produit, Lot D : à risque (−20 % ou plus en 4 semaines, ou aucun devoir depuis 14 jours), en croissance (+10 % ou plus), sinon stable.
    class SchoolTrendTest < ActiveSupport::TestCase
      def trend(start, now, assignment: true) = SchoolTrend.new(learners_start: start, learners_now: now, recent_assignment: assignment)

      test "100 to 70 is at risk with −30 %" do
        assert_equal :at_risk, trend(100, 70).status
        assert_in_delta(-30.0, trend(100, 70).change)
      end

      test "exactly −20 % is at risk, −19 % is stable" do
        assert_equal :at_risk, trend(100, 80).status
        assert_equal :stable, trend(100, 81).status
      end

      test "exactly +10 % is growing, +9 % is stable" do
        assert_equal :growing, trend(100, 110).status
        assert_equal :stable, trend(100, 109).status
      end

      test "no assignment for 14 days is at risk even when learners grow" do
        assert_equal :at_risk, trend(100, 130, assignment: false).status
      end

      test "without a starting point there is no change and no growth claim" do
        assert_nil trend(0, 12).change
        assert_equal :stable, trend(0, 12).status
        assert_equal :at_risk, trend(0, 12, assignment: false).status
      end

      test "next step follows the status" do
        assert_equal :call_director, trend(100, 70).next_step
        assert_equal :ask_testimonial, trend(100, 120).next_step
        assert_equal :view_file, trend(100, 100).next_step
      end
    end
  end
end

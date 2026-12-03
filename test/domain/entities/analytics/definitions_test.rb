require "test_helper"

module Entities
  module Analytics
    # Les définitions de l'écran AARRR (PRD §4) : Ruby pur, aucune base.
    class DefinitionsTest < ActiveSupport::TestCase
      D = Definitions

      test "a student signed up on the 1st at 23:50 who completes an exercise on the 8th at 23:00 is activated" do
        signed = Time.utc(2026, 3, 1, 23, 50)

        assert D.student_activated?(signed_up_at: signed, completed_at: Time.utc(2026, 3, 8, 23, 0))
        assert_not D.student_activated?(signed_up_at: signed, completed_at: Time.utc(2026, 3, 9, 0, 0))
        assert_not D.student_activated?(signed_up_at: signed, completed_at: signed - 1)
      end

      test "a teacher is activated with 5 distinct students and not with 4" do
        assert D.teacher_activated?(distinct_students: 5)
        assert_not D.teacher_activated?(distinct_students: 4)
      end

      test "active in week 2 means active at least one day from D8 to D14 after signup" do
        first = Date.new(2026, 3, 1)

        assert_not D.active_week_2?(signed_up_on: first, active_on: Date.new(2026, 3, 5))
        assert_not D.active_week_2?(signed_up_on: first, active_on: Date.new(2026, 3, 8))
        assert D.active_week_2?(signed_up_on: first, active_on: Date.new(2026, 3, 9))
        assert D.active_week_2?(signed_up_on: first, active_on: Date.new(2026, 3, 15))
        assert_not D.active_week_2?(signed_up_on: first, active_on: Date.new(2026, 3, 16))
      end

      test "k is referral signups per signup and nil without any signup" do
        assert_in_delta 0.42, D.k(referral_signups: 42, signups: 100)
        assert_nil D.k(referral_signups: 3, signups: 0)
      end

      test "share with a card is a percentage of the active students, nil without active student" do
        assert_in_delta 18.0, D.card_share(carded: 9, active: 50)
        assert_nil D.card_share(carded: 0, active: 0)
      end

      test "a rate is a percentage rounded to one decimal, nil on an empty whole" do
        assert_in_delta 30.0, D.rate(3, 10)
        assert_in_delta 33.3, D.rate(1, 3)
        assert_nil D.rate(0, 0)
      end

      test "revenue counts the month of activation: activations minus cancellations" do
        assert_equal 20_000, D.net_revenue(activated_xof: 20_000, cancelled_xof: 0)
        assert_equal(-10_000, D.net_revenue(activated_xof: 0, cancelled_xof: 10_000))
      end
    end
  end
end

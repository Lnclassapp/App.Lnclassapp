require "test_helper"

# Pilotage produit, vague 2 Lot G : les seuils de « À corriger » (au moins 20 séances, moins de 30 % de bonnes réponses ou plus de
# 30 % d'abandon) sont des constantes du domaine, éprouvées à leurs bornes.
class Entities::Analytics::ContentRulesTest < ActiveSupport::TestCase
  Rules = Entities::Analytics::ContentRules

  test "the thresholds are 20 sessions and 30 percent" do
    assert_equal 20, Rules::MIN_SESSIONS
    assert_equal 30, Rules::WEAK_CORRECT_PERCENT
    assert_equal 30, Rules::HIGH_ABANDONMENT_PERCENT
  end

  test "rate is a percentage, nil without a denominator" do
    assert_in_delta 12.5, Rules.rate(1, 8)
    assert_in_delta 30.0, Rules.rate(3, 10)
    assert_nil Rules.rate(3, 0)
  end

  test "a correct rate under 30 percent is low, exactly 30 is not, nil is not" do
    assert Rules.low_correct_rate?(29.9)
    assert_not Rules.low_correct_rate?(30.0)
    assert_not Rules.low_correct_rate?(nil)
  end

  test "an abandonment rate over 30 percent is high, exactly 30 is not, nil is not" do
    assert Rules.high_abandonment_rate?(30.1)
    assert_not Rules.high_abandonment_rate?(30.0)
    assert_not Rules.high_abandonment_rate?(nil)
  end

  test "19 sessions are not enough, 20 are, whatever the rates" do
    assert_not Rules.weak?(sessions: 19, correct_rate: 0.0, abandonment_rate: 100.0)
    assert Rules.weak?(sessions: 20, correct_rate: 0.0, abandonment_rate: 0.0)
  end

  test "an exercise is weak on either rate, not when both sit on the border" do
    assert Rules.weak?(sessions: 20, correct_rate: 29.0, abandonment_rate: 10.0)
    assert Rules.weak?(sessions: 20, correct_rate: 80.0, abandonment_rate: 31.0)
    assert_not Rules.weak?(sessions: 20, correct_rate: 30.0, abandonment_rate: 30.0)
    assert_not Rules.weak?(sessions: 20, correct_rate: nil, abandonment_rate: 0.0)
  end

  test "a session is lost when abandoned, or completed under 30 percent" do
    assert Rules.lost_session?(status: "abandoned", score_percent: nil)
    assert Rules.lost_session?(status: "completed", score_percent: 29)
    assert_not Rules.lost_session?(status: "completed", score_percent: 30)
    assert_not Rules.lost_session?(status: "started", score_percent: nil)
  end
end

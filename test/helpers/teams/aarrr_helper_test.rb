require "test_helper"

# UDR tableau de bord AARRR : variations, libellés de cohorte et de pas, en texte seul.
module Teams
  class AarrrHelperTest < ActionView::TestCase
    test "a variation is signed: plus when it grows, the minus sign when it falls, nothing when flat" do
      assert_equal "+50#{NBSP}%", aarrr_delta(15, 10)
      assert_equal "#{MINUS}30#{NBSP}%", aarrr_delta(7, 10)
      assert_equal "0#{NBSP}%", aarrr_delta(10, 10)
    end

    test "a variation without a base to compare to is not measured" do
      not_measured = t("analytics.shared.not_measured")

      assert_equal not_measured, aarrr_delta(nil, 10)
      assert_equal not_measured, aarrr_delta(10, nil)
      assert_equal not_measured, aarrr_delta(10, 0)
    end

    test "a weekly cohort is labelled by its week, a daily one by its day, and so are their steps" do
      date = Date.new(2026, 11, 2)

      assert_equal t("analytics.dashboard.cohorts.week_of", date: l(date, format: "%-d %b")), aarrr_cohort_label(date, "week")
      assert_equal l(date, format: "%-d %b"), aarrr_cohort_label(date, "day")
      assert_equal t("analytics.dashboard.cohorts.step_week", n: 3), aarrr_step_label("week", 3)
      assert_equal t("analytics.dashboard.cohorts.step_day", n: 3), aarrr_step_label("day", 3)
    end
  end
end

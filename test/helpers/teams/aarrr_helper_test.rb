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

    test "a funnel step is read as a share of the previous one and as a meter value against the top step" do
      assert_equal "50#{NBSP}%", aarrr_funnel_share(5, 10)
      assert_nil aarrr_funnel_share(nil, 10)
      assert_nil aarrr_funnel_share(5, nil)
      assert_nil aarrr_funnel_share(5, 0)

      assert_equal 25, aarrr_funnel_meter(5, 20)
      assert_equal 100, aarrr_funnel_meter(30, 20)
      assert_equal 0, aarrr_funnel_meter(nil, 20)
      assert_equal 0, aarrr_funnel_meter(5, nil)
      assert_equal 0, aarrr_funnel_meter(5, 0)
    end

    test "a cohort rate takes the tint of its band" do
      assert_equal "bg-brand/5", aarrr_cohort_tint(10)
      assert_equal "bg-brand/50", aarrr_cohort_tint(100)
    end

    test "the five tiles read their own figures, a tile not measured has no figure" do
      tiles = {
        acquisition: { value: 120, previous: 100, since: nil, sources: [ { source: "whatsapp", count: 70 }, { source: "inconnue", count: 50 } ] },
        activation: { value: 62.4, previous: 50, since: nil, activated: 62, total: 100 },
        retention: { value: 41.0, previous: nil, since: nil, size: 80, active: 33, cohort: Date.new(2026, 11, 2) },
        referral: { value: 0.456, previous: 0.4, since: nil },
        revenue: { value: 125_000, previous: 100_000, since: nil, card_share: 33.4 }
      }

      cards = aarrr_tile_cards(tiles, "students").index_by { it[:key] }

      assert_equal %i[acquisition activation retention referral revenue], cards.keys
      assert_equal "120", cards[:acquisition][:figure]
      assert_match(/#{aarrr_number(70)}/, cards[:acquisition][:detail])
      assert_equal "62#{NBSP}%", cards[:activation][:figure]
      assert_equal "41#{NBSP}%", cards[:retention][:figure]
      assert_equal "0,46", cards[:referral][:figure]
      assert_equal "125#{NBSP}000#{NBSP}FCFA", cards[:revenue][:figure]
      assert_equal "#funnel", cards[:acquisition][:anchor]
      assert_equal "+20#{NBSP}%", cards[:acquisition][:delta]

      blank = tiles.transform_values { { value: nil, previous: nil, since: nil } }
      empty = aarrr_tile_cards(blank, "teachers")

      assert_equal [ nil ] * 5, empty.pluck(:figure)
      assert_equal [ nil ] * 5, empty.pluck(:detail)
    end
  end
end

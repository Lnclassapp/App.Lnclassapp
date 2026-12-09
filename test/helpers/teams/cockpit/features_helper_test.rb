require "test_helper"

# UDR « cockpit de l'équipe » § Fonctionnalités : pourcentages et jours en texte, « — » sans mesure (jamais 0 %), verdict dit par un mot.
module Teams
  module Cockpit
    class FeaturesHelperTest < ActionView::TestCase
      include ComponentsHelper

      NBSP = FeaturesHelper::NBSP

      test "a percentage drops a useless decimal and keeps a significant one, the percent sign after a non-breaking space" do
        assert_equal "86#{NBSP}%", feature_percent(86.0)
        assert_equal "33,3#{NBSP}%", feature_percent(33.3)
        assert_equal "0#{NBSP}%", feature_percent(0.0)
      end

      test "an absent measure is a dash, for percentages and for days" do
        assert_equal "—", feature_percent(nil)
        assert_equal "—", feature_days(nil)
      end

      test "days per month keep one decimal and a comma" do
        assert_equal "5,1", feature_days(5.1)
        assert_equal "2,0", feature_days(2.0)
      end

      test "the bar width stays inside the 0 to 100 viewBox" do
        assert_equal 0, feature_bar_width(nil)
        assert_equal 33.3, feature_bar_width(33.3)
        assert_equal 100, feature_bar_width(140.0)
      end

      test "a day reads « 7 nov. »" do
        assert_equal "7 nov.", feature_day(Date.new(2026, 11, 7))
        assert_equal "6 déc.", feature_day(Date.new(2026, 12, 6))
      end

      test "a verdict is a badge with its word, no verdict is a dash" do
        assert_equal "—", feature_verdict_badge(nil)
        Entities::Analytics::FeatureVerdict::ALL.zip([ "Cœur", "Pousser", "Améliorer", "Trop tôt" ]).each do |verdict, word|
          assert_includes feature_verdict_badge(verdict), word
        end
      end

      test "every verdict has a tone" do
        assert_equal Entities::Analytics::FeatureVerdict::ALL.sort, FeaturesHelper::VERDICT_TONES.keys.sort
      end
    end
  end
end

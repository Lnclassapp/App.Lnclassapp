require "test_helper"

# UDR « cockpit de l'équipe », onglet Établissements : variation en texte, mini-courbe SVG, classes par statut.
module Teams
  class SchoolHealthHelperTest < ActionView::TestCase
    NBSP = CockpitHelper::NBSP
    MINUS = CockpitHelper::MINUS

    test "a change is signed in text, a missing starting point is a dash" do
      assert_equal "+18#{NBSP}%", school_health_change(18.2)
      assert_equal "#{MINUS}31#{NBSP}%", school_health_change(-30.6)
      assert_equal "0#{NBSP}%", school_health_change(0.2)
      assert_equal "—", school_health_change(nil)
    end

    test "a series is scaled to its own amplitude and a flat series runs along the middle" do
      assert_equal "0.0,3.0 40.0,19.0 80.0,11.0", school_health_points([ 100, 50, 75 ])
      assert_equal "0.0,11.0 80.0,11.0", school_health_points([ 40, 40 ])
    end

    test "the series is told in plain words and each status has its own classes" do
      assert_equal I18n.t("teams.cockpit.school_healths.show.series_label", from: 100, to: 70), school_health_series_label([ 100, 90, 70 ])
      assert_match "warning", school_health_pill_class(:at_risk)
      assert_match "success", school_health_stroke_class(:growing)
    end
  end
end

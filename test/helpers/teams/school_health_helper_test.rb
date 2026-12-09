require "test_helper"

# Onglet « Établissements » du Cockpit : tendance en signe et en mot, mini-courbe SVG, jamais la couleur seule.
module Teams
  class SchoolHealthHelperTest < ActionView::TestCase
    NBSP = CockpitHelper::NBSP
    MINUS = CockpitHelper::MINUS

    test "the change is signed, and a missing starting point is a dash" do
      assert_equal "+18#{NBSP}%", school_health_change(18.2)
      assert_equal "#{MINUS}31#{NBSP}%", school_health_change(-31)
      assert_equal "0#{NBSP}%", school_health_change(0.2)
      assert_equal CockpitHelper::DASH, school_health_change(nil)
    end

    test "the points follow the series, and a flat series is drawn in the middle" do
      assert_equal "0.0,3.0 40.0,19.0 80.0,11.0", school_health_points([ 10, 0, 5 ])
      assert_equal "0.0,11.0 40.0,11.0 80.0,11.0", school_health_points([ 4, 4, 4 ])
    end
  end
end

require "test_helper"

# ux-compte-enseignant, Lot A : le sigle de la pastille d'une classe, sans base.
class Classroom::TeacherHomeHelperTest < ActionView::TestCase
  test "level initial and series letter, or the short level name" do
    assert_equal "TD", classroom_sigle("Tle D 1", "Tle")
    assert_equal "2C", classroom_sigle("2nde C", "2nde")
    assert_equal "1D", classroom_sigle("1ère D", "1ère")
    assert_equal "3e", classroom_sigle("3ème 1", "3ème")
    assert_equal "6e", classroom_sigle("6ème", "6ème")
    assert_equal "Cl", classroom_sigle("Classe", nil)
  end
end

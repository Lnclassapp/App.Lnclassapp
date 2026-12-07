require "test_helper"

# ux-compte-enseignant, Lots A et G : le sigle de la pastille d'une classe, la règle des pastilles de niveau et leur icône, sans base.
class Classroom::TeacherHomeHelperTest < ActionView::TestCase
  Level = Data.define(:level_slug, :series_slug, :label, :short_label)

  def levels(count) = Array.new(count) { |index| Level.new(level_slug: "6eme", series_slug: nil, label: "6ème #{index}", short_label: "6e") }

  test "level initial, series letter and number, or the short level name and number" do
    assert_equal "TD", classroom_sigle("Tle D", "Tle")
    assert_equal "2C", classroom_sigle("2nde C", "2nde")
    assert_equal "1D", classroom_sigle("1ère D", "1ère")
    assert_equal "1A1", classroom_sigle("1re A 1", "1ère")
    assert_equal "TA2", classroom_sigle("Tle A 2", "Tle")
    assert_equal "TD1", classroom_sigle("Tle D 1", "Tle")
    assert_equal "3e1", classroom_sigle("3ème 1", "3ème")
    assert_equal "6e", classroom_sigle("6ème", "6ème")
    assert_equal "Cl", classroom_sigle("Classe", nil)
  end

  test "two classes of the same level and series never share a sigle" do
    sigles = [ "1ère A 1", "1ère A 2", "1ère D", "Tle A 1", "Tle A 2", "Tle D", "3ème 1", "3ème 2" ].map { classroom_sigle(it, it.split.first) }

    assert_equal sigles.size, sigles.uniq.size
  end

  test "up to 8 level pastilles are all shown; beyond, the first 6 and a « Plus » pastille" do
    assert_equal [ levels(8), false ], course_level_pastilles(levels(8))
    shown, more = course_level_pastilles(levels(9))

    assert_equal levels(9).first(6), shown
    assert more
    assert_equal [ [], false ], course_level_pastilles([])
  end

  test "one icon per level, the series of a level sharing it" do
    assert_equal %w[pencil ruler calculator trophy book-open light-bulb academic-cap],
                 %w[6eme 5eme 4eme 3eme 2nde 1ere tle].map { level_icon(it) }
    assert_equal "academic-cap", level_icon("autre")
    assert_equal "academic-cap", level_icon(nil)
  end
end

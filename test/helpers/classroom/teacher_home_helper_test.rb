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
    assert_equal "TD1", classroom_sigle("Tle D1", "Tle")
    assert_equal "1A2", classroom_sigle("1ère A2", "1ère")
    assert_equal "6A", classroom_sigle("6ème A", "6ème")
    assert_equal "Cl", classroom_sigle("Classe", nil)
  end

  test "two classes of the same level and series never share a sigle" do
    sigles = [ "1ère A 1", "1ère A 2", "1ère D", "Tle A 1", "Tle A 2", "Tle D", "3ème 1", "3ème 2" ].map { classroom_sigle(it, it.split.first) }

    assert_equal sigles.size, sigles.uniq.size
  end

  test "« Inviter » counts in the 8 pastilles: up to 7 levels all shown, from 8 the first 6 and « Plus »" do
    assert_equal [ levels(7), false ], course_level_pastilles(levels(7))
    shown, more = course_level_pastilles(levels(8))

    assert_equal levels(8).first(6), shown
    assert more
    assert_equal [ [], false ], course_level_pastilles([])
    # Salle de révision + « Inviter » : 8 pastilles au plus, « Plus » comprise.
    assert_equal [ levels(6), false ], course_level_pastilles(levels(6), fixed: 2)
    assert_equal [ levels(5), true ], course_level_pastilles(levels(7), fixed: 2)
    assert_equal [ levels(8), false ], course_level_pastilles(levels(8), fixed: 0)
    assert_equal [ levels(9).first(7), true ], course_level_pastilles(levels(9), fixed: 0)
  end

  test "one icon per level, the series of a level sharing it" do
    assert_equal %w[pencil ruler calculator trophy book-open light-bulb academic-cap],
                 %w[6eme 5eme 4eme 3eme 2nde 1ere tle].map { level_icon(it) }
    assert_equal "academic-cap", level_icon("autre")
    assert_equal "academic-cap", level_icon(nil)
  end

  # Pilotage produit, Lot I (UDR « accueil enseignant » §3.2, §3.4).
  test "overdue_when: the weekday up to 7 days, the date beyond; the day is the given one" do
    today = Date.new(2026, 12, 9)

    assert_equal "échu lundi", overdue_when(Date.new(2026, 12, 7), today:)
    assert_equal "échu mercredi", overdue_when(Date.new(2026, 12, 2), today:)
    assert_equal "échu le 1 déc.", overdue_when(Date.new(2026, 12, 1), today:)
  end

  test "overdue_when reads today by default" do
    assert_equal "échu #{I18n.l(Date.current - 1, format: '%A')}", overdue_when(Date.current - 1)
  end

  test "the catalogue of a level, of its series and of the only subject; without any, all of it" do
    assert_equal "/courses?level=tle&material=svt&series=d", level_catalogue_path("tle", "d", "svt")
    assert_equal "/courses?level=3eme", level_catalogue_path("3eme", nil, nil)
    assert_equal "/courses", level_catalogue_path(nil, nil, nil)
  end

  test "week returns: copies handed in and expected, added up per classroom" do
    row = Struct.new(:classroom_public_id, :done, :present)

    assert_equal({ "a" => [ 3, 8 ], "b" => [ 0, 5 ] }, week_returns([ row.new("a", 2, 4), row.new("b", 0, 5), row.new("a", 1, 4) ]))
    assert_empty week_returns([])
  end
end

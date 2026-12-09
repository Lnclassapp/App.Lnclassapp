require "test_helper"

# UDR accueil direction §3.2, §3.3 : les mots de l'accueil de la direction : « N sur M » (« — » sans dénominateur), l'écart en
# semaines ou en mois, l'écart d'élèves en texte, signe et flèche.
class SchoolAdmin::DirectionHomeHelperTest < ActionView::TestCase
  Ratio = Queries::School::DirectionHomeQuery::Ratio
  Gap = Entities::School::TeacherAdoption::Gap

  test "a ratio reads « N sur M », and « — » when nothing was expected" do
    assert_equal "27 sur 38", direction_ratio(Ratio.new(done: 27, total: 38))
    assert_equal "0 sur 4", direction_ratio(Ratio.new(done: 0, total: 4))
    assert_equal "—", direction_ratio(Ratio.new(done: 0, total: 0))
  end

  test "a gap is said in weeks, then in months, with the plural" do
    assert_equal "1 semaine", school_admin_gap_text(Gap.new(unit: :weeks, count: 1))
    assert_equal "3 semaines", school_admin_gap_text(Gap.new(unit: :weeks, count: 3))
    assert_equal "2 mois", school_admin_gap_text(Gap.new(unit: :months, count: 2))
  end

  test "the change reads with a sign and an arrow, in students; none when there is nothing to compare" do
    assert_equal "↑ 13 de plus", direction_change_text(13)
    assert_equal "↓ 2 de moins", direction_change_text(-2)
    assert_equal "= autant que la semaine d'avant", direction_change_text(0)
    assert_nil direction_change_text(nil)
  end
end

require "test_helper"

# Pilotage produit, Lot J (UDR « accueil élève » §3.3) : la série de la semaine est personnelle : le nombre de jours, du lundi
# au dimanche, où l'élève a terminé au moins un exercice, sur un objectif de 5 ; zéro jour, rien à montrer.
class Entities::Classroom::WeeklyStreakTest < ActiveSupport::TestCase
  Streak = Entities::Classroom::WeeklyStreak
  # Un mercredi.
  TODAY = Date.new(2026, 12, 9)

  def streak(*days) = Streak.from_days(days, today: TODAY)

  test "the goal is five days" do
    assert_equal 5, Streak::GOAL
  end

  test "two completions the same day count one day" do
    assert_equal 1, streak(TODAY, TODAY).days
  end

  test "the week runs from Monday to Sunday: the Sunday before is out, the Monday is in, the Sunday after is out too" do
    assert_equal 0, streak(Date.new(2026, 12, 6)).days
    assert_equal 1, streak(Date.new(2026, 12, 7)).days
    assert_equal 2, streak(Date.new(2026, 12, 7), Date.new(2026, 12, 13)).days
    assert_equal 0, streak(Date.new(2026, 12, 14)).days
  end

  test "nothing to show at zero days; shown from the first day" do
    assert_not_predicate streak, :visible?
    assert_predicate streak(TODAY), :visible?
  end

  test "the five segments fill up to the goal, and stay full beyond it while the count tells the truth" do
    assert_equal [ 3, 3 ], streak(*Date.new(2026, 12, 7)..Date.new(2026, 12, 9)).then { [ it.days, it.filled ] }
    assert_equal [ 7, 5 ], streak(*Date.new(2026, 12, 7)..Date.new(2026, 12, 13)).then { [ it.days, it.filled ] }
  end
end

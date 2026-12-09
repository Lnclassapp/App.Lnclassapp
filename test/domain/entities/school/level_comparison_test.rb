require "test_helper"

# UDR accueil direction §3.4 : seul le niveau le plus faible reçoit un détail (« 2 devoirs rendus sur 40 attendus ») ; un
# niveau sans devoir attendu ne se compare pas, et un seul niveau comparable n'a personne à qui être comparé.
module Entities
  module School
    class LevelComparisonTest < ActiveSupport::TestCase
      Row = Data.define(:slug, :submitted, :expected)

      test "the weakest level is the lowest share of handed-in work, by the exact ratio, not by the count" do
        rows = [ Row.new("6eme", 9, 10), Row.new("3eme", 2, 40), Row.new("tle", 30, 100) ]

        assert_equal "3eme", LevelComparison.weakest_slug(rows)
      end

      test "a tie goes to the first level received" do
        assert_equal "6eme", LevelComparison.weakest_slug([ Row.new("6eme", 1, 2), Row.new("3eme", 2, 4) ])
      end

      test "a level with nothing expected is not compared" do
        assert_equal "3eme", LevelComparison.weakest_slug([ Row.new("6eme", 0, 0), Row.new("5eme", 9, 10), Row.new("3eme", 5, 10) ])
      end

      test "fewer than two comparable levels give no weakest level" do
        assert_nil LevelComparison.weakest_slug([ Row.new("6eme", 1, 10) ])
        assert_nil LevelComparison.weakest_slug([ Row.new("6eme", 1, 10), Row.new("3eme", 0, 0) ])
        assert_nil LevelComparison.weakest_slug([])
      end
    end
  end
end

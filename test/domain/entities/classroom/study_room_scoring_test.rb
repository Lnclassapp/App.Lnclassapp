require "test_helper"

module Entities
  module Classroom
    # Lot F de la Salle de révision : barème sur 20 réparti sur les questions, note d'un sujet automatique, classement.
    class StudyRoomScoringTest < ActiveSupport::TestCase
      Scoring = StudyRoomScoring

      test "the twenty points are shared equally by half points and the rest goes to the last question" do
        assert_equal({}, Scoring.manual_scale([]))
        assert_equal({ "q1" => 20.0 }, Scoring.manual_scale(%w[q1]))
        assert_equal({ "q1" => 10.0, "q2" => 10.0 }, Scoring.manual_scale(%w[q1 q2]))
        assert_equal({ "q1" => 6.5, "q2" => 6.5, "q3" => 7.0 }, Scoring.manual_scale(%w[q1 q2 q3]))
        assert_equal({ "q1" => 5.0, "q2" => 5.0, "q3" => 5.0, "q4" => 5.0 }, Scoring.manual_scale(%w[q1 q2 q3 q4]))
        assert_equal [ 2.5, 2.5, 3.0, 3.0, 3.0, 3.0, 3.0 ], Scoring.manual_scale((1..7).map { "q#{it}" }).values
      end

      test "whatever the number of questions every share is positive, the total is exactly twenty and no question carries the whole rest" do
        (1..100).each do |count|
          shares = Scoring.manual_scale((1..count).map { "q#{it}" }).values
          assert shares.all?(&:positive?), "#{count} questions : #{shares.inspect}"
          assert_in_delta 20.0, shares.sum, 1e-9, "#{count} questions"
          assert_operator shares.max - shares.min, :<=, count > 40 ? 0.01 + 1e-9 : 0.5, "#{count} questions"
        end
        assert_equal [ 1.0 ] * 20, Scoring.manual_scale((1..20).map { "q#{it}" }).values
        assert_equal [ 0.5, 0.5, 1.0 ], Scoring.manual_scale((1..21).map { "q#{it}" }).values.values_at(0, 1, 20)
        assert_equal 20.0, Scoring.manual_scale((1..21).map { "q#{it}" }).values.sum
      end

      test "an automatic subject shares the twenty points between the questions that correct themselves only" do
        questions = [ { "key" => "q1", "input" => "choice_one", "points" => 3 }, { "key" => "q2", "input" => "long_text", "points" => 5 },
                      { "key" => "q3", "input" => "choice_one", "points" => 1 } ]
        corrections = { "q1" => { "correct" => [ "a" ] }, "q3" => { "correct" => [ "b" ] } }
        assert_equal({ "q1" => 10.0, "q3" => 10.0 }, Scoring.auto_scale(questions, corrections))
      end

      test "the mark adds the shares of the right questions and is empty when no question is judged" do
        scale = { "q1" => 6.5, "q2" => 6.5, "q3" => 7.0 }
        assert_nil Scoring.mark(scale, {})
        assert_equal 13.5, Scoring.mark(scale, { "q1" => :correct, "q2" => :wrong, "q3" => :correct })
        assert_equal 0.0, Scoring.mark(scale, { "q1" => :wrong, "q2" => :blank })
        assert_equal 20.0, Scoring.mark(scale, scale.transform_values { :correct })
      end

      test "the ranking sorts by decreasing mark, ties share a rank and the unmarked come last" do
        rows = [ { name: "Bintou T.", mark: 12.0, own: false }, { name: "Awa", mark: 15.5, own: true }, { name: "Kofi K.", mark: nil, own: false },
                 { name: "Yao B.", mark: 12.0, own: false }, { name: "Mia D.", mark: 9.0, own: false } ]
        ranked = Scoring.rank(rows)
        assert_equal [ "Awa", "Bintou T.", "Yao B.", "Mia D.", "Kofi K." ], ranked.map(&:name)
        assert_equal [ 1, 2, 2, 4, nil ], ranked.map(&:rank)
        assert_equal [ true, false, false, false, false ], ranked.map(&:own)
        assert_equal [], Scoring.rank([])
        unmarked = Scoring.rank([ { name: "Zoé", mark: nil, own: false }, { name: "Abel", mark: nil, own: false }, { name: "Mia", mark: 0.0, own: false } ])
        assert_equal [ "Mia", "Abel", "Zoé" ], unmarked.map(&:name)
        assert_equal [ 1, nil, nil ], unmarked.map(&:rank)
      end
    end
  end
end

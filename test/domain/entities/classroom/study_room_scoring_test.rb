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
        assert_equal 20.0, Scoring.manual_scale(%w[q1 q2 q3 q4 q5 q6 q7]).values.sum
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
      end
    end
  end
end

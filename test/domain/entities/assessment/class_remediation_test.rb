require "test_helper"

module Entities
  module Assessment
    # ux-compte-enseignant, Lot C (ADR-0101 §4.2, décision du porteur du 2026-12-05) : la remédiation à faire en classe prend un
    # exercice de la banque de la même fiche, jamais celui du devoir, et vise les questions les moins réussies de la classe.
    class ClassRemediationTest < ActiveSupport::TestCase
      Candidate = Data.define(:id, :exercise_type)

      test "targets: the two least successful questions, worst first, numbered from 1" do
        assert_equal [ 4, 3 ], ClassRemediation.targets(rates: [ 90, 80, 50, 40 ])
        assert_equal [ 1, 2 ], ClassRemediation.targets(rates: [ 20, 20, 90 ])
      end

      test "targets: a question nobody answered or fully succeeded is not a target" do
        assert_equal [ 2 ], ClassRemediation.targets(rates: [ nil, 60, 100 ])
        assert_empty ClassRemediation.targets(rates: [ 100, 100 ])
        assert_empty ClassRemediation.targets(rates: [ nil, nil ])
        assert_empty ClassRemediation.targets(rates: [])
      end

      test "pick: a fixation of the same sheet other than the assigned exercise" do
        pick = ClassRemediation.pick(exercises: [ Candidate.new(1, "fixation"), Candidate.new(2, "evaluation"), Candidate.new(3, "fixation") ],
                                     assigned_exercise_id: 1)

        assert_equal 3, pick.id
      end

      test "pick: never the assigned exercise itself, even when it is the only one" do
        assert_nil ClassRemediation.pick(exercises: [ Candidate.new(1, "fixation") ], assigned_exercise_id: 1)
        assert_nil ClassRemediation.pick(exercises: [], assigned_exercise_id: 1)
      end
    end
  end
end

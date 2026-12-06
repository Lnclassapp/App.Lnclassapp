require "test_helper"

module Queries
  module Assessment
    # ux-compte-enseignant, Lot C (ADR-0101 §4.4) : la remédiation à faire en classe d'un devoir échu : un exercice publié de la
    # même fiche que le devoir (jamais le devoir), la lacune de la fiche lue chez les élèves présents, les questions à viser.
    # La correction n'est pas lue ici : le contrôleur la lit après RevealAnswersPolicy.
    class ClassRemediationQueryTest < ActiveSupport::TestCase
      setup do
        @classroom = create_classroom(school_year: "2026-2027")
        @teacher = create_teacher(classrooms: [ @classroom ])
        @essential = create_essential(name: "Lever une forme indéterminée", sheet: { "pitfall" => "Conclure « 0/0 = 0 »." })
        @assigned = create_exercise(essential: @essential, title: "Calculer des limites", questions: 3)
        @assignment = create_assignment(classroom: @classroom, assignable: @assigned, by: @teacher)
        @students = Array.new(3) { create_student(classroom: @classroom) }
      end

      def gap(student, essential: @essential)
        source = create_exercise_session(student:, exercise: @assigned, status: "completed", score_percent: 30)
        create_gap(student:, essential:, source_session: source)
      end

      def proposal(rates: [ 80, 40, 20 ], show_roster: true)
        ClassRemediationQuery.new.call(classroom_public_id: @classroom.public_id, assignment_public_id: @assignment.public_id,
                                       rates:, show_roster:)
      end

      test "an exercise of the same sheet other than the assignment, aimed at the least successful questions, with the gap and the pitfall" do
        other = create_exercise(essential: @essential, title: "S'entraîner aux formes 0/0", questions: 2)
        gap(@students.first)
        gap(@students.second)

        result = proposal

        assert_equal other.public_id, result.exercise_public_id
        assert_equal "S'entraîner aux formes 0/0", result.exercise_title
        assert_equal 2, result.question_count
        assert_equal [ 3, 2 ], result.targets
        assert_equal "Lever une forme indéterminée", result.essential_name
        assert_equal [ 2, 3 ], [ result.gap_count, result.present ]
        assert_equal "Conclure « 0/0 = 0 ».", result.pitfall
      end

      test "never the assigned exercise: nothing else on the sheet, no proposal" do
        gap(@students.first)

        assert_nil proposal
      end

      test "no proposal without a gap on the sheet, without a target question, or without the roster right" do
        create_exercise(essential: @essential)
        assert_nil proposal

        gap(@students.first)
        assert_nil proposal(rates: [ 100, 100, 100 ])
        assert_nil proposal(show_roster: false)
        assert_not_nil proposal
      end

      test "a gap of another sheet, a draft exercise or an unknown assignment gives nothing" do
        create_exercise(essential: @essential, status: "draft")
        gap(@students.first, essential: create_essential(course: @essential.course))
        assert_nil proposal

        assert_nil ClassRemediationQuery.new.call(classroom_public_id: @classroom.public_id, assignment_public_id: "unknown",
                                                  rates: [ 10 ], show_roster: true)
      end

      test "a leaving student's gap is not counted" do
        create_exercise(essential: @essential)
        gap(@students.first)
        Orm::ClassroomStudent.where(student_id: @students.first.id).update_all(left_at: Time.current)

        assert_nil proposal
      end

      test "an exercise of a whole lesson (no sheet) has nothing to remedy" do
        assignment = create_assignment(classroom: @classroom, assignable: create_lesson_wide_exercise, by: @teacher)

        assert_nil ClassRemediationQuery.new.call(classroom_public_id: @classroom.public_id, assignment_public_id: assignment.public_id,
                                                  rates: [ 10 ], show_roster: true)
      end
    end
  end
end

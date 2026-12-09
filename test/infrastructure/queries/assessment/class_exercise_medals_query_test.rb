require "test_helper"

module Queries
  module Assessment
    # ux-assignation-enseignant, lot C : les médailles de la classe sous chaque exercice assigné, rien d'une autre classe ni d'un élève parti.
    class ClassExerciseMedalsQueryTest < ActiveSupport::TestCase
      setup do
        @school = create_school
        @classroom = create_classroom(school: @school)
        @other = create_classroom(school: @school)
        @exercise = create_exercise
        @assignment = create_assignment(classroom: @classroom, assignable: @exercise)
        @other_assignment = create_assignment(classroom: @other, assignable: @exercise)
      end

      def call(exercises = [ @exercise ]) = ClassExerciseMedalsQuery.new.call(classroom_public_id: @classroom.public_id, exercise_ids: exercises.map(&:public_id))

      def treated(student, score, assignment = @assignment)
        session = create_exercise_session(student:, exercise: @exercise, status: "completed", score_percent: score, classroom_assignment: assignment)
        create_attempt(session:)
      end

      test "counts the present students of the class by medal, the perfect copy with the gold" do
        treated(create_student(classroom: @classroom), 100)
        treated(create_student(classroom: @classroom), 85)
        treated(create_student(classroom: @classroom), 72)
        treated(create_student(classroom: @classroom), 55)

        assert_equal({ gold: 2, silver: 1, bronze: 1 }, call.fetch(@exercise.public_id))
      end

      test "ignores another class, a departed student and an unassigned exercise" do
        gone = create_student(classroom: @classroom)
        treated(gone, 90)
        Orm::ClassroomStudent.where(student_id: gone.id).update_all(left_at: 1.minute.ago)
        elsewhere = create_student(classroom: @other)
        treated(elsewhere, 90, @other_assignment)
        free = create_exercise
        create_exercise_session(student: create_student(classroom: @classroom), exercise: free, status: "completed", score_percent: 90)

        assert_equal({ gold: 0, silver: 0, bronze: 0 }, call([ @exercise, free ]).fetch(@exercise.public_id))
        assert_not call([ @exercise, free ]).key?(free.public_id)
      end

      test "a retired assignment counts for nothing" do
        treated(create_student(classroom: @classroom), 90)
        @assignment.update!(status: "archived", archived_at: Time.current, archived_by: @assignment.assigned_by)

        assert_equal({}, call)
      end

      test "an unknown classroom or no exercise reads nothing" do
        assert_equal({}, ClassExerciseMedalsQuery.new.call(classroom_public_id: "inconnue", exercise_ids: [ @exercise.public_id ]))
        assert_equal({}, call([]))
      end
    end
  end
end

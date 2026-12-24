require "test_helper"

# ADR-0097 §4.5 : une médaille ne se lit dans une classe que depuis une copie de ses assignations (la médaille enregistrée, si sa session en est une, ou la meilleure copie traitée).
module Queries
  module Assessment
    class MedalsTest < ActiveSupport::TestCase
      setup do
        @school = create_school
        @class_a = create_classroom(school: @school)
        @class_b = create_classroom(school: @school)
        @exercise = create_exercise
        @assignment_a = create_assignment(classroom: @class_a, assignable: @exercise)
        @assignment_b = create_assignment(classroom: @class_b, assignable: @exercise)
        @student = create_student(classroom: @class_a)
        Orm::ClassroomStudent.create!(classroom: @class_b, student: @student, primary: false, joined_at: Time.current, joined_via: "standard")
      end

      test "a gold won by a session of the assignment of class B is not read from class A" do
        session = create_exercise_session(student: @student, exercise: @exercise, status: "completed", classroom_assignment: @assignment_b)
        create_badge(student: @student, exercise: @exercise, level: "gold", session:)

        assert_equal({}, Medals.by_assignment(assignment_ids: [ @assignment_a.id ]))
        assert_equal({ @assignment_b.id => { @student.id => :gold } }, Medals.by_assignment(assignment_ids: [ @assignment_b.id ]))
      end

      test "a medal won by a solo session (no assignment) is read from no assignment" do
        session = create_exercise_session(student: @student, exercise: @exercise, status: "completed", classroom_assignment: nil)
        create_badge(student: @student, exercise: @exercise, level: "gold", session:)

        assert_equal({}, Medals.by_assignment(assignment_ids: [ @assignment_a.id, @assignment_b.id ]))
      end

      test "a medal raised outside the assignment does not hide the one its own treated copy earned" do
        session = create_exercise_session(student: @student, exercise: @exercise, status: "completed", score_percent: 72, classroom_assignment: @assignment_a)
        create_attempt(session:)
        solo = create_exercise_session(student: @student, exercise: @exercise, status: "completed", score_percent: 100, classroom_assignment: nil)
        create_badge(student: @student, exercise: @exercise, level: "diamond", session: solo)

        assert_equal({ @assignment_a.id => { @student.id => :silver } }, Medals.by_assignment(assignment_ids: [ @assignment_a.id ]))
        assert_equal({ @class_a.id => { @student.id => { silver: 1 } } }, Medals.by_classroom(classroom_ids: [ @class_a.id ]))
        assert_equal({ @student.id => { silver: 1 } }, Medals.by_student_in_school(school_id: @school.id, student_ids: [ @student.id ]))
      end

      test "an empty copy gives no medal" do
        create_exercise_session(student: @student, exercise: @exercise, status: "completed", score_percent: 0, classroom_assignment: @assignment_a)

        assert_equal({}, Medals.by_assignment(assignment_ids: [ @assignment_a.id ]))
      end

      # UDR-0205 : la règle SQL dit la même chose que Grading.medal_earned?.
      test "an almost empty copy gives no medal; half answered, or 10/20 displayed, gives one" do
        exercise = create_exercise(questions: 5)
        assignment = create_assignment(classroom: @class_a, assignable: exercise)
        medal = lambda do |answered, score|
          Orm::QuestionAttempt.delete_all
          Orm::ExerciseSession.delete_all
          session = create_exercise_session(student: @student, exercise:, status: "completed", score_percent: score, classroom_assignment: assignment)
          exercise.questions.first(answered).each { create_attempt(session:, question: it) }
          expected = Entities::Assessment::Grading.medal_earned?(score, answered:, question_count: 5)
          found = Medals.by_assignment(assignment_ids: [ assignment.id ]).dig(assignment.id, @student.id)
          assert_equal expected, !found.nil?, "#{answered} réponses, #{score} %"
          found
        end

        assert_equal [ nil, nil, nil, :bronze ], (0..3).map { medal.(it, 20) }
        assert_equal [ nil, :bronze ], [ 47, 48 ].map { medal.(1, it) }
      end

      test "a notebook question counts as answered" do
        exercise = create_exercise(questions: 1)
        create_kind_question(exercise:, question_type: "notebook", answers: [])
        assignment = create_assignment(classroom: @class_a, assignable: exercise)
        create_exercise_session(student: @student, exercise:, status: "completed", score_percent: 0, classroom_assignment: assignment)

        assert_equal :bronze, Medals.by_assignment(assignment_ids: [ assignment.id ]).dig(assignment.id, @student.id)
      end

      test "a departed or anonymized student's treated copy is read from no classroom distribution" do
        gone = create_student(classroom: @class_a)
        anonymous = create_student(classroom: @class_a)
        [ @student, gone, anonymous ].each do |student|
          session = create_exercise_session(student:, exercise: @exercise, status: "completed", score_percent: 90, classroom_assignment: @assignment_a)
          create_attempt(session:)
        end
        Orm::ClassroomStudent.where(student_id: gone.id).update_all(left_at: 1.minute.ago)
        Orm::User.where(id: anonymous.id).update_all(anonymized_at: Time.current)

        assert_equal({ @student.id => { gold: 1 } }, Medals.by_classroom(classroom_ids: [ @class_a.id ])[@class_a.id])
      end

      test "the stored medal counts when it is higher than the copy, the copy when it is higher than the stored medal" do
        copy = create_exercise_session(student: @student, exercise: @exercise, status: "completed", score_percent: 72, classroom_assignment: @assignment_a)
        create_attempt(session: copy)
        create_badge(student: @student, exercise: @exercise, level: "gold", session: copy)
        assert_equal :gold, Medals.by_assignment(assignment_ids: [ @assignment_a.id ]).dig(@assignment_a.id, @student.id)

        Orm::ExerciseBadge.update_all(level: "bronze")
        assert_equal :silver, Medals.by_assignment(assignment_ids: [ @assignment_a.id ]).dig(@assignment_a.id, @student.id)
        assert_equal({ @student.id => { silver: 1 } }, Medals.by_classroom(classroom_ids: [ @class_a.id ])[@class_a.id])
      end

      test "an empty copy with a score, a copy not completed and one answered alone give no medal on the three reads" do
        create_exercise_session(student: @student, exercise: @exercise, status: "completed", score_percent: 90, classroom_assignment: @assignment_a)
        started = create_exercise_session(student: @student, exercise: @exercise, status: "started", classroom_assignment: @assignment_a)
        create_attempt(session: started)
        solo = create_exercise_session(student: @student, exercise: @exercise, status: "completed", score_percent: 100, classroom_assignment: nil)
        create_attempt(session: solo)

        assert_equal({}, Medals.by_assignment(assignment_ids: [ @assignment_a.id ]))
        assert_equal({}, Medals.by_classroom(classroom_ids: [ @class_a.id ]))
        assert_equal({}, Medals.by_student_in_school(school_id: @school.id, student_ids: [ @student.id ]))
      end

      test "an exercise assigned twice to the class gives one medal in the class, each assignment its own" do
        @assignment_a.update_columns(status: "archived", archived_at: Time.current)
        again = create_assignment(classroom: @class_a, assignable: @exercise)
        [ [ @assignment_a, 90 ], [ again, 60 ] ].each do |assignment, score|
          session = create_exercise_session(student: @student, exercise: @exercise, status: "completed", score_percent: score, classroom_assignment: assignment)
          create_attempt(session:)
        end

        by_assignment = Medals.by_assignment(assignment_ids: [ @assignment_a.id, again.id ])
        assert_equal [ :gold, :bronze ], [ by_assignment.dig(@assignment_a.id, @student.id), by_assignment.dig(again.id, @student.id) ]
        assert_equal({ @student.id => { gold: 1 } }, Medals.by_classroom(classroom_ids: [ @class_a.id ])[@class_a.id])
        assert_equal({ @student.id => { gold: 1 } }, Medals.by_student_in_school(school_id: @school.id, student_ids: [ @student.id ]))
      end

      test "nothing asked for: no medal, and no query" do
        assert_no_queries do
          assert_equal({}, Medals.by_assignment(assignment_ids: []))
          assert_equal({}, Medals.by_classroom(classroom_ids: []))
          assert_equal({}, Medals.by_student_in_school(school_id: @school.id, student_ids: []))
        end
      end

      test "by_assignment reads only the students asked for" do
        other = create_student(classroom: @class_a)
        [ @student, other ].each do |student|
          session = create_exercise_session(student:, exercise: @exercise, status: "completed", score_percent: 90, classroom_assignment: @assignment_a)
          create_attempt(session:)
        end

        assert_equal({ @assignment_a.id => { @student.id => :gold } },
                     Medals.by_assignment(assignment_ids: [ @assignment_a.id ], student_ids: [ @student.id ]))
      end
    end
  end
end

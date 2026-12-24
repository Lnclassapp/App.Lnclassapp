require "test_helper"

# ux-assignation-enseignant, lot E : la médaille, la note et l'échéance de l'élève lui-même sur les exercices d'une feuille.
class Queries::Assessment::StudentSheetResultsQueryTest < ActiveSupport::TestCase
  setup do
    @classroom = create_classroom
    @student = create_student(classroom: @classroom)
    @ex = create_exercise
    @other = create_exercise
  end

  def call(**) = Queries::Assessment::StudentSheetResultsQuery.new.call(student_id: @student.id, exercise_public_ids: [ @ex.public_id, @other.public_id ], **)

  def treated(student, exercise, score)
    session = create_exercise_session(student:, exercise:, status: "completed", score_percent: score)
    create_attempt(session:)
    session
  end

  test "nothing to read without exercises" do
    assert_equal Queries::Assessment::StudentSheetResultsQuery::EMPTY, Queries::Assessment::StudentSheetResultsQuery.new.call(student_id: @student.id, exercise_public_ids: [])
  end

  test "the best treated copy gives the medal, the grade and the result page; diamond counts with gold" do
    treated(@student, @ex, 60)
    best = treated(@student, @ex, 75)
    treated(@student, @ex, 70)
    perfect = treated(@student, @other, 100)

    done = call.done

    assert_equal [ best.public_id, :silver, 15 ], done[@ex.public_id].to_h.values
    assert_equal [ perfect.public_id, :gold, 20 ], done[@other.public_id].to_h.values
  end

  test "an almost empty copy is done without a medal; a copy that earned one goes first, even with a lower grade" do
    exercise = create_exercise(questions: 5)
    read = -> { Queries::Assessment::StudentSheetResultsQuery.new.call(student_id: @student.id, exercise_public_ids: [ exercise.public_id ]).done[exercise.public_id] }
    sparse = treated(@student, exercise, 20)
    assert_equal [ sparse.public_id, nil ], [ read.call.session_public_id, read.call.tier ]

    half = create_exercise_session(student: @student, exercise:, status: "completed", score_percent: 10)
    exercise.questions.first(3).each { create_attempt(session: half, question: it) }
    assert_equal [ half.public_id, :bronze ], [ read.call.session_public_id, read.call.tier ]
  end

  test "a blank copy, a copy in progress and another student's copy are not done" do
    create_exercise_session(student: @student, exercise: @ex, status: "completed", score_percent: 90)
    create_exercise_session(student: @student, exercise: @other, status: "started")
    treated(create_student(classroom: @classroom), @ex, 100)

    assert_empty call.done
    assert_empty call.due
  end

  test "the due date is the one of the assignment of the student's class, nil without a date; other classes and inactive ones are ignored" do
    create_assignment(classroom: @classroom, assignable: @ex, due_on: Date.current + 2)
    create_assignment(classroom: @classroom, assignable: @other)
    create_assignment(classroom: create_classroom, assignable: @ex, due_on: Date.current + 1)

    assert_equal({ @ex.public_id => Date.current + 2, @other.public_id => nil }, call(due_public_ids: [ @ex.public_id, @other.public_id ]).due)
    assert_equal({ @ex.public_id => Date.current + 2 }, call(due_public_ids: [ @ex.public_id ]).due)
  end
end

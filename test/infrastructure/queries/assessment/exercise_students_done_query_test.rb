require "test_helper"

# ux-assignation-enseignant, lot F : « N élèves l'ont fait » sur la carte de l'équipe (élèves distincts, copies traitées, tous établissements).
class Queries::Assessment::ExerciseStudentsDoneQueryTest < ActiveSupport::TestCase
  setup do
    @ex = create_exercise
    @other = create_exercise
  end

  def call(ids = [ @ex.public_id, @other.public_id ]) = Queries::Assessment::ExerciseStudentsDoneQuery.new.call(exercise_public_ids: ids)

  def treated(student, exercise, score = 80, status: "completed")
    session = create_exercise_session(student:, exercise:, status:, score_percent: score)
    create_attempt(session:)
    session
  end

  test "nothing to read without exercises" do
    assert_equal({}, call([]))
  end

  test "two copies of the same student count once, every school together, one grouped read for all exercises" do
    first = create_student(classroom: create_classroom)
    treated(first, @ex, 40)
    treated(first, @ex, 90)
    treated(create_student(classroom: create_classroom), @ex)
    treated(first, @other)

    counts = call

    assert_equal 2, counts[@ex.public_id]
    assert_equal 1, counts[@other.public_id]
  end

  test "a copy in progress and a blank copy are not counted; an exercise nobody did is absent" do
    treated(create_student(classroom: create_classroom), @ex, status: "started")
    create_exercise_session(student: create_student(classroom: create_classroom), exercise: @ex, status: "completed", score_percent: 90)

    assert_equal 0, call.fetch(@ex.public_id, 0)
    assert_equal 0, call.fetch(@other.public_id, 0)
  end
end

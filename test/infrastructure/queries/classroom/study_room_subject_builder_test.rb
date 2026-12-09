require "test_helper"

# Lot D de la Salle de révision (ADR-0153) : le mélange du sujet figé n'est jamais l'ordre de la correction.
class Queries::Classroom::StudyRoomSubjectBuilderTest < ActiveSupport::TestCase
  test "the shuffled options of an ordering question never come in the order of the correction, whatever the session" do
    course = create_course
    exercise = create_exercise(course:, lesson_wide: true, questions: 0)
    create_kind_question(exercise:, question_type: "ordering", answers: %w[premier deuxième troisième])

    orders = (1..60).map do |id|
      session = Orm::StudyRoomSession.new(id:, course:, exercise_public_ids: [ exercise.public_id ])
      Queries::Classroom::StudyRoomSubjectBuilder.new.call(session).corrections.dig("q1", "order")
    end

    assert(orders.none? { it == %w[o1 o2 o3] })
    assert_operator orders.uniq.size, :>, 1
  end
end

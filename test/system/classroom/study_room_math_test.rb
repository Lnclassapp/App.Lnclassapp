require "application_system_test_case"

# Recette Develop du 2026-12-09, défaut 1 : le sujet, la copie et les réponses de la Salle de révision montraient le LaTeX brut
# (« $x^2$ ») au lieu de la formule. Les conteneurs portent désormais le contrôleur `math`, comme la leçon et la fiche.
class Classroom::StudyRoomMathTest < ApplicationSystemTestCase
  setup do
    @classroom = create_classroom(study_room_pilot: true)
    @student = create_student(classroom: @classroom)
    @teacher = create_teacher(classrooms: [ @classroom ])
    sign_in_as @student
  end

  test "the subject of a running session renders its formulas" do
    session = math_session(starts_at: 2.minutes.ago, ends_at: 20.minutes.from_now)
    visit study_room_copy_path("classe", @classroom, session)

    assert_selector "#study_room_q1 .katex"
    assert_no_text "\\int_0^2"
  end

  test "the results render the formulas of the subject and of the answers" do
    session = math_session(starts_at: 40.minutes.ago, ends_at: 10.minutes.ago)
    built = Queries::Classroom::StudyRoomSubjectBuilder.new.call(session)
    Orm::StudyRoomSubject.create!(study_room_session: session, questions: built.questions, corrections: built.corrections, frozen_at: session.starts_at)
    Orm::StudyRoomCopy.create!(study_room_session: session, student: @student, answers: { "q1" => "$F(x) = x^3 + x$" }, revision: 1,
                               saved_at: session.starts_at + 5.minutes, frozen_at: session.ends_at)
    visit study_room_results_path("classe", @classroom, session)

    find("#study_room_result_q1 summary").click
    assert_selector "#study_room_result_q1 .katex", minimum: 2
    assert_selector "#study_room_own_q1 .katex"
    assert_no_text "\\int_0^2"
    assert_no_text "x^3"
  end

  private

  def math_session(starts_at:, ends_at:)
    Orm::StudyRoomSession.create!(classroom: @classroom, organizer: @teacher, title: "Intégrales", starts_at:, ends_at:,
                                  custom_questions: [ { "type" => "written", "prompt" => "Calcule $\\int_0^2 (3x^2 + 1)\\,dx$", "details" => "" } ]).tap do
      Orm::StudyRoomParticipation.create!(study_room_session: it, student: @student)
    end
  end
end

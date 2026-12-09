require "test_helper"

# Lot D de la Salle de révision (ADR-0153) : sans séance, ou sans sujet figé, les dépôts ne donnent aucun état à décider.
class Repositories::Classroom::StudyRoomStateRepositoriesTest < ActiveSupport::TestCase
  setup do
    course = create_course
    classroom = create_classroom(level: course.level, series: course.series, study_room_pilot: true)
    @student = create_student(classroom:)
    teacher = create_teacher(classrooms: [ classroom ], material: course.material)
    @session = Orm::StudyRoomSession.create!(classroom:, organizer: teacher, title: "Révision", starts_at: 1.hour.ago, ends_at: 1.hour.from_now,
                                             custom_questions: [ { "type" => "written", "prompt" => "Explique", "details" => "" } ])
  end

  test "the subject repository yields no state for an unknown session and a state for a known one" do
    repository = Repositories::Classroom::StudyRoomSubjectRepository.new

    assert_equal :none, repository.locked(session_id: 0) { |state| state.nil? ? :none : :some }
    repository.locked(session_id: @session.id) { |state| assert_not state.frozen }
  end

  test "the copy repository yields no state for an unknown session or a session without frozen subject" do
    repository = Repositories::Classroom::StudyRoomCopyRepository.new

    assert_equal :none, repository.locked(session_id: 0, student_id: @student.id) { |state| state.nil? ? :none : :some }
    assert_equal :none, repository.locked(session_id: @session.id, student_id: @student.id) { |state| state.nil? ? :none : :some }
  end

  test "the copy repository reads a first copy as revision zero and a later one as its revision" do
    Repositories::Classroom::StudyRoomSubjectRepository.new.freeze(session_id: @session.id, at: Time.current)
    repository = Repositories::Classroom::StudyRoomCopyRepository.new

    repository.locked(session_id: @session.id, student_id: @student.id) { |state| assert_equal 0, state.revision }
    repository.store(session_id: @session.id, student_id: @student.id, revision: 2, answers: { "q1" => "x" }, at: Time.current)
    repository.locked(session_id: @session.id, student_id: @student.id) { |state| assert_equal 2, state.revision }
  end
end

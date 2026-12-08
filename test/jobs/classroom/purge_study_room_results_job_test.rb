require "test_helper"

# Salle de révision (ADR-0153) : copies, sujets figés, corrigés et notes sont conservés jusqu'à la fin de l'année scolaire.
class Classroom::PurgeStudyRoomResultsJobTest < ActiveJob::TestCase
  setup do
    course = create_course
    @classroom = create_classroom(level: course.level, series: course.series, study_room_pilot: true)
    @student = create_student(classroom: @classroom)
    @teacher = create_teacher(classrooms: [ @classroom ], material: course.material)
  end

  test "it removes the results of past school years only and keeps the sessions" do
    old = results_of(Time.zone.local(2026, 6, 20, 10))
    current = results_of(Time.zone.local(2026, 11, 20, 10))
    counts = nil
    travel_to Time.zone.local(2026, 12, 8, 4) do
      counts = Classroom::PurgeStudyRoomResultsJob.perform_now
    end
    assert_equal({ grades: 1, answer_keys: 1, copies: 1, subjects: 1 }, counts)
    assert_equal [ 0, 0, 0, 0 ], counts_of(old)
    assert_equal [ 1, 1, 1, 1 ], counts_of(current)
    assert_equal 2, Orm::StudyRoomSession.count
  end

  test "the first of September closes the school year" do
    old = results_of(Time.zone.local(2027, 6, 20, 10))
    travel_to Time.zone.local(2027, 8, 31, 23, 59) do
      Classroom::PurgeStudyRoomResultsJob.perform_now
    end
    assert_equal [ 1, 1, 1, 1 ], counts_of(old)
    travel_to Time.zone.local(2027, 9, 1, 0, 1) do
      Classroom::PurgeStudyRoomResultsJob.perform_now
    end
    assert_equal [ 0, 0, 0, 0 ], counts_of(old)
  end

  test "nothing to purge is not an error" do
    assert_equal({ grades: 0, answer_keys: 0, copies: 0, subjects: 0 }, Classroom::PurgeStudyRoomResultsJob.perform_now)
  end

  test "a failed purge raises instead of reading the counts of a failure" do
    failing = Object.new
    failing.define_singleton_method(:call) { Shared::Result.failure(:locked) }
    UseCases::Classroom::PurgeStudyRoomResults.define_singleton_method(:new) { |**| failing }
    error = begin
      assert_raises(RuntimeError) { Classroom::PurgeStudyRoomResultsJob.perform_now }
    ensure
      UseCases::Classroom::PurgeStudyRoomResults.singleton_class.remove_method(:new)
    end
    assert_equal "Study room results purge failed: locked", error.message
  end

  private

  def results_of(ends_at)
    session = Orm::StudyRoomSession.create!(classroom: @classroom, organizer: @teacher, title: "Séance", starts_at: ends_at - 30.minutes, ends_at:,
                                            custom_questions: [ { "type" => "written", "prompt" => "Écris", "details" => "" } ])
    Orm::StudyRoomParticipation.create!(study_room_session: session, student: @student)
    Orm::StudyRoomSubject.create!(study_room_session: session, questions: [], corrections: {}, frozen_at: session.starts_at)
    Orm::StudyRoomCopy.create!(study_room_session: session, student: @student, answers: {}, revision: 1, saved_at: session.starts_at, frozen_at: ends_at)
    Orm::StudyRoomAnswerKey.create!(study_room_session: session, entries: { "q1" => "k" }, published_by: @teacher, published_at: ends_at)
    Orm::StudyRoomGrade.create!(study_room_session: session, student: @student, mark: 12, graded_by: @teacher)
    session
  end

  def counts_of(session)
    [ Orm::StudyRoomCopy, Orm::StudyRoomSubject, Orm::StudyRoomAnswerKey, Orm::StudyRoomGrade ].map { it.where(study_room_session_id: session.id).count }
  end
end

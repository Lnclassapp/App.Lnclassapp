require "test_helper"

# Lot D de la Salle de révision (ADR-0153) : l'écriture d'une copie et la clôture prennent le même verrou de séance.
# Pendant que la clôture le tient, l'écriture attend ; elle voit ensuite la séance close et est refusée. Sans le verrou côté
# clôture, l'écriture passerait aussitôt (et serait enregistrée après l'échéance). Hors transaction de test : chaque fil a la sienne.
class StudyRoomClosingConcurrencyTest < ActiveSupport::TestCase
  self.use_transactional_tests = false

  PAUSE = 0.5

  setup do
    @level = create_level
    @classroom = create_classroom(level: @level)
    @student = create_student(classroom: @classroom)
    @ends = Time.zone.now.change(usec: 0) + 30.minutes
    @session = Orm::StudyRoomSession.create!(classroom: @classroom, organizer: @student, title: "Révision du soir", starts_at: @ends - 30.minutes, ends_at: @ends,
                                             custom_questions: [ { "type" => "written", "prompt" => "Explique", "details" => "" } ])
    Orm::StudyRoomParticipation.create!(study_room_session: @session, student: @student)
    freeze_subject
  end

  teardown do
    Orm::StudyRoomCopy.where(study_room_session_id: @session.id).delete_all
    Orm::StudyRoomSubject.where(study_room_session_id: @session.id).delete_all
    Orm::StudyRoomParticipation.where(study_room_session_id: @session.id).delete_all
    @session.delete
    Orm::ClassroomStudent.where(classroom_id: @classroom.id).delete_all
    Orm::User.where(id: @student.id).delete_all
    school = @classroom.school
    @classroom.delete
    @level.delete
    drena = school.drena_id
    school.delete
    Orm::Drena.where(id: drena).delete_all
  end

  # Le verrou est pris par `locked` ; `close` signale qu'il l'a, puis attend avant de clore, comme une clôture lente.
  class HoldingClosing < Repositories::Classroom::StudyRoomClosingRepository
    def initialize(held, release)
      super()
      @held = held
      @release = release
    end

    def close(session_id:, at:)
      @held << true
      @release.pop
      super
    end
  end

  def freeze_subject
    UseCases::Classroom::FreezeStudyRoomSubject.new(policy: ->(_) { true }, subjects: Repositories::Classroom::StudyRoomSubjectRepository.new, clock: -> { @ends - 10.minutes })
                                               .call(session_id: @session.id, access: :student)
  end

  def close(held, release)
    ActiveRecord::Base.connection_pool.with_connection do
      UseCases::Classroom::CloseStudyRoomSession.new(sessions: HoldingClosing.new(held, release), event_log: Repositories::Analytics::EventLogRepository.new, clock: -> { @ends + 1 }).call(session_id: @session.id)
    end
  end

  # Une écriture décidée avant l'échéance : seule la clôture déjà passée sous le verrou peut la refuser.
  def write
    ActiveRecord::Base.connection_pool.with_connection do
      UseCases::Classroom::SaveStudyRoomCopy.new(policy: ->(state) { state.participant }, copies: Repositories::Classroom::StudyRoomCopyRepository.new, clock: -> { @ends - 1 })
                                            .call(session_id: @session.id, student_id: @student.id, revision: 1, answers: { "q1" => "trop tard" })
    end
  end

  test "a write waits while the closing holds the session lock, then is refused and nothing is stored" do
    held = Queue.new
    release = Queue.new
    closing = Thread.new { close(held, release) }
    held.pop
    writing = Thread.new { write }

    assert_nil writing.join(PAUSE), "the write must wait for the closing lock"
    release << true

    assert closing.value.success?
    assert_equal :expired, writing.value.code
    assert_equal 0, Orm::StudyRoomCopy.where(study_room_session_id: @session.id).count
    assert_not_nil @session.reload.closed_at
  end
end

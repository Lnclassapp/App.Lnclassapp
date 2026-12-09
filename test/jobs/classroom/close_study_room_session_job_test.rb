require "test_helper"

# Lot D de la Salle de révision (ADR-0153) : le job lit le Result de la clôture au lieu de réussir en silence.
class Classroom::CloseStudyRoomSessionJobTest < ActiveJob::TestCase
  setup do
    course = create_course
    classroom = create_classroom(level: course.level, series: course.series, study_room_pilot: true)
    teacher = create_teacher(classrooms: [ classroom ], material: course.material)
    @ends = Time.zone.now.change(usec: 0) + 30.minutes
    @session = Orm::StudyRoomSession.create!(classroom:, organizer: teacher, title: "Révision du soir", starts_at: @ends - 30.minutes, ends_at: @ends,
                                             custom_questions: [ { "type" => "written", "prompt" => "Explique", "details" => "" } ])
  end

  test "before the deadline the job plans itself again at the deadline and closes nothing" do
    travel_to @ends - 1.minute do
      assert_enqueued_with(job: Classroom::CloseStudyRoomSessionJob, args: [ @session.id ], at: @ends) do
        Classroom::CloseStudyRoomSessionJob.perform_now(@session.id)
      end
    end
    assert_nil @session.reload.closed_at
  end

  test "the new deadline is read again from the database when the session was extended" do
    later = @ends + 10.minutes
    @session.update!(ends_at: later)
    travel_to @ends + 1.second do
      assert_enqueued_with(job: Classroom::CloseStudyRoomSessionJob, at: later) do
        Classroom::CloseStudyRoomSessionJob.perform_now(@session.id)
      end
    end
  end

  test "after the deadline the job closes the session at the deadline" do
    travel_to @ends + 2.hours do
      assert_no_enqueued_jobs { Classroom::CloseStudyRoomSessionJob.perform_now(@session.id) }
    end
    assert_in_delta @ends.to_f, @session.reload.closed_at.to_f, 1
  end

  test "running twice is idempotent and keeps the first closing time" do
    travel_to @ends + 1.hour do
      2.times { Classroom::CloseStudyRoomSessionJob.perform_now(@session.id) }
    end
    assert_in_delta @ends.to_f, @session.reload.closed_at.to_f, 1
  end

  test "a session that no longer exists is logged without personal data and nothing is raised" do
    id = @session.id
    Orm::StudyRoomSession.where(id:).delete_all
    lines = []
    logger = Logger.new(StringIO.new).tap { |it| it.formatter = proc { |_, _, _, message| lines << message } }
    original = Rails.logger
    Rails.logger = logger
    Classroom::CloseStudyRoomSessionJob.perform_now(id)
    Rails.logger = original
    assert_equal 1, lines.size
    assert_includes lines.first, "not_found"
    assert_includes lines.first, "session_id=#{id}"
  ensure
    Rails.logger = original if original
  end

  test "an unexpected closing failure is raised so that the queue sees it and retries" do
    error = assert_raises(Classroom::CloseStudyRoomSessionJob::Failed) do
      with_closing_result(Shared::Result.failure(:forbidden)) { Classroom::CloseStudyRoomSessionJob.perform_now(@session.id) }
    end
    assert_includes error.message, "code=forbidden"
    assert_includes error.message, "session_id=#{@session.id}"
  end

  test "a session deleted between the closing attempt and the replanning is logged and not replanned" do
    id = @session.id
    Orm::StudyRoomSession.where(id:).delete_all
    lines = []
    original = Rails.logger
    Rails.logger = Logger.new(StringIO.new).tap { |it| it.formatter = proc { |_, _, _, message| lines << message } }
    assert_no_enqueued_jobs do
      with_closing_result(Shared::Result.failure(:unavailable)) { Classroom::CloseStudyRoomSessionJob.perform_now(id) }
    end
    assert_equal 1, lines.size
    assert_includes lines.first, "session_id=#{id}"
  ensure
    Rails.logger = original if original
  end

  private

  def with_closing_result(result, &) = stub_any_instance(UseCases::Classroom::CloseStudyRoomSession, :call, ->(**) { result }, &)
end

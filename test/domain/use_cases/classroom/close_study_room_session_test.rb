require "test_helper"

module UseCases
  module Classroom
    class CloseStudyRoomSessionTest < ActiveSupport::TestCase
      State = Data.define(:window, :closed)
      Completion = Data.define(:student_id, :school_id, :classroom_id, :kind, :size)

      class FakeSessions
        attr_reader :closings

        def initialize(state, completions: [])
          @state = state
          @completions = completions
          @closings = []
        end

        def locked(session_id:)
          yield @state
        end

        def close(session_id:, at:)
          @closings << at
          @state = State.new(window: @state.window, closed: true)
          @completions
        end
      end

      setup do
        @ends = Time.utc(2026, 12, 8, 10, 30)
        @window = Entities::Classroom::StudyRoomWindow.new(starts_at: @ends - 30.minutes, ends_at: @ends)
        @sessions = FakeSessions.new(State.new(window: @window, closed: false))
        @log = FakeEventLog.new
      end

      test "does not close before the deadline" do
        result = use_case(@ends - 1).call(session_id: 1)
        assert_equal :unavailable, result.code
        assert_empty @sessions.closings
      end

      test "closes at the deadline and a late run still closes with the effective deadline" do
        assert use_case(@ends + 2.hours).call(session_id: 1).success?
        assert_equal [ @ends ], @sessions.closings
      end

      test "a repeated closing does nothing the second time" do
        first = use_case(@ends).call(session_id: 1)
        second = use_case(@ends + 1.minute).call(session_id: 1)
        assert first.value.closed_now
        assert second.success?
        assert_not second.value.closed_now
        assert_equal 1, @sessions.closings.size
      end

      test "an unknown session is not found" do
        assert_equal :not_found, CloseStudyRoomSession.new(sessions: FakeSessions.new(nil), event_log: @log, clock: -> { @ends }).call(session_id: 9).code
        assert_empty @log.events
      end

      # Lot E5 (pilotage-produit) : study_room_session_completed, un par membre qui a rendu une copie, une seule fois par séance.
      test "la clôture écrit study_room_session_completed pour chaque élève qui a rendu une copie, à l'échéance, une seule fois" do
        completions = [ Completion.new(student_id: 7, school_id: 3, classroom_id: 5, kind: "classroom", size: 12),
                        Completion.new(student_id: 8, school_id: 3, classroom_id: 5, kind: "classroom", size: 12) ]
        @sessions = FakeSessions.new(State.new(window: @window, closed: false), completions:)

        use_case(@ends + 1.hour).call(session_id: 44)
        use_case(@ends + 2.hours).call(session_id: 44)

        events = @log.named("study_room_session_completed")
        assert_equal [ [ 7, "student", 3, 5, "src:44:7", { "kind" => "classroom", "size" => 12 }, @ends ],
                       [ 8, "student", 3, 5, "src:44:8", { "kind" => "classroom", "size" => 12 }, @ends ] ],
                     events.map { [ it.user_id, it.role, it.school_id, it.classroom_id, it.dedup_key, it.properties, it.occurred_at ] }
      end

      test "une séance sans copie rendue n'écrit rien, ni avant l'échéance" do
        @sessions = FakeSessions.new(State.new(window: @window, closed: false), completions: [ Completion.new(student_id: 7, school_id: 3, classroom_id: nil, kind: "private", size: 2) ])
        use_case(@ends - 1).call(session_id: 44)
        assert_empty @log.events

        @sessions = FakeSessions.new(State.new(window: @window, closed: false))
        use_case(@ends).call(session_id: 44)
        assert_empty @log.events
      end

      private

      def use_case(at) = CloseStudyRoomSession.new(sessions: @sessions, event_log: @log, clock: -> { at })
    end
  end
end

require "test_helper"

module UseCases
  module Classroom
    class CloseStudyRoomSessionTest < ActiveSupport::TestCase
      State = Data.define(:window, :closed)

      class FakeSessions
        attr_reader :closings

        def initialize(state)
          @state = state
          @closings = []
        end

        def locked(session_id:)
          yield @state
        end

        def close(session_id:, at:)
          @closings << at
          @state = State.new(window: @state.window, closed: true)
        end
      end

      setup do
        @ends = Time.utc(2026, 12, 8, 10, 30)
        @window = Entities::Classroom::StudyRoomWindow.new(starts_at: @ends - 30.minutes, ends_at: @ends)
        @sessions = FakeSessions.new(State.new(window: @window, closed: false))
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
        assert_equal :not_found, CloseStudyRoomSession.new(sessions: FakeSessions.new(nil), clock: -> { @ends }).call(session_id: 9).code
      end

      private

      def use_case(at) = CloseStudyRoomSession.new(sessions: @sessions, clock: -> { at })
    end
  end
end

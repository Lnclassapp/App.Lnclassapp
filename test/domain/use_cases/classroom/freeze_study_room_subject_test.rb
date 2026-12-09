require "test_helper"

module UseCases
  module Classroom
    class FreezeStudyRoomSubjectTest < ActiveSupport::TestCase
      State = Data.define(:window, :frozen)

      class FakeSubjects
        attr_reader :freezes

        def initialize(state)
          @state = state
          @freezes = []
        end

        def locked(session_id:)
          yield @state
        end

        def freeze(session_id:, at:)
          @freezes << at
          @state = State.new(window: @state.window, frozen: true)
        end
      end

      setup do
        @starts = Time.utc(2026, 12, 8, 10)
        @subjects = FakeSubjects.new(State.new(window: Entities::Classroom::StudyRoomWindow.new(starts_at: @starts, ends_at: @starts + 600), frozen: false))
      end

      test "does not freeze before the start" do
        assert_equal :unavailable, use_case(@starts - 1).call(session_id: 1, access: :student).code
        assert_empty @subjects.freezes
      end

      test "freezes once at the start, later calls reuse the frozen version" do
        assert use_case(@starts).call(session_id: 1, access: :student).value.frozen_now
        assert_not use_case(@starts + 5).call(session_id: 1, access: :student).value.frozen_now
        assert_equal [ @starts ], @subjects.freezes
      end

      test "refuses an actor who is not a student" do
        assert_equal :forbidden, use_case(@starts).call(session_id: 1, access: :teacher).code
        assert_empty @subjects.freezes
      end

      test "refuses a non-participant and a student outside the room, and freezes nothing" do
        [ :guest, :student_outside_room ].each do |access|
          assert_equal :forbidden, use_case(@starts + 1).call(session_id: 1, access:).code
        end
        assert_empty @subjects.freezes
      end

      private

      def use_case(at) = FreezeStudyRoomSubject.new(policy: ->(access) { access == :student }, subjects: @subjects, clock: -> { at })
    end
  end
end

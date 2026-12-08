require "test_helper"

module UseCases
  module Classroom
    class SaveStudyRoomCopyTest < ActiveSupport::TestCase
      Opened = Data.define(:window, :participant, :closed, :revision, :question_keys)

      # Le fake rejoue le contrat du dépôt : l'état est lu et l'écriture décidée sous le même verrou.
      class FakeCopies
        attr_reader :stored

        def initialize(state) = @state = state

        def locked(session_id:, student_id:)
          yield @state
        end

        def store(session_id:, student_id:, revision:, answers:, at:)
          @stored = { revision:, answers:, at: }
        end
      end

      setup do
        @starts = Time.utc(2026, 12, 8, 10, 0, 0)
        @ends = @starts + 30.minutes
        @window = Entities::Classroom::StudyRoomWindow.new(starts_at: @starts, ends_at: @ends)
      end

      test "accepts a write one second before the deadline" do
        result = call(at: @ends - 1)
        assert result.success?
        assert_equal 3, @copies.stored.fetch(:revision)
      end

      test "refuses a write at the exact deadline even though no closing ran" do
        result = call(at: @ends)
        assert_equal :expired, result.code
        assert_nil @copies.stored
      end

      test "refuses a write before the start" do
        assert_equal :expired, call(at: @starts - 1).code
        assert_nil @copies.stored
      end

      test "accepts a write at the exact start" do
        assert call(at: @starts).success?
      end

      test "refuses a removed or never enrolled participant" do
        assert_equal :forbidden, call(at: @starts + 1.minute, participant: false).code
        assert_nil @copies.stored
      end

      test "refuses once the session is closed" do
        assert_equal :expired, call(at: @starts + 1.minute, closed: true).code
      end

      test "an older or equal revision never replaces a newer one and is not an error" do
        [ 5, 4 ].each do |revision|
          result = call(at: @starts + 1.minute, revision:, stored_revision: 5)
          assert result.success?
          assert_not result.value.stored
          assert_equal 5, result.value.revision
          assert_nil @copies.stored
        end
      end

      test "rejects unknown questions and malformed answers" do
        assert_equal :invalid, call(at: @starts + 1.minute, answers: { "q9" => "x" }).code
        assert_equal :invalid, call(at: @starts + 1.minute, answers: { "q1" => 12 }).code
        assert_equal :invalid, call(at: @starts + 1.minute, answers: { "q1" => "x" * 2_001 }).code
        assert_equal :invalid, call(at: @starts + 1.minute, revision: -1).code
        assert_equal :not_found, call(at: @starts + 1.minute, state: nil).code
      end

      test "accepts the three answer shapes" do
        answers = { "q1" => "texte", "q2" => [ "o1", "o2" ], "q3" => { "o1" => "o2" } }
        assert call(at: @starts + 1.minute, answers:).success?
        assert_equal answers, @copies.stored.fetch(:answers)
      end

      private

      def call(at:, participant: true, closed: false, revision: 3, stored_revision: 2, answers: { "q1" => "réponse" }, state: :default)
        state = Opened.new(window: @window, participant:, closed:, revision: stored_revision, question_keys: %w[q1 q2 q3]) if state == :default
        @copies = FakeCopies.new(state)
        SaveStudyRoomCopy.new(policy: ->(state) { state.participant }, copies: @copies, clock: -> { at }).call(session_id: 1, student_id: 2, revision:, answers:)
      end
    end
  end
end

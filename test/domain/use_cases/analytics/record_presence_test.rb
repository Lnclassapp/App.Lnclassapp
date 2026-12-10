require "test_helper"

module UseCases
  module Analytics
    class RecordPresenceTest < ActiveSupport::TestCase
      class FakePresences
        include Ports::Analytics::PresencePort
        attr_reader :calls

        def initialize(result: true) = (@calls = []; @result = result)

        def add_beat(user_id:, day:, at:) = (@calls << { user_id:, day:, at: }; @result)
      end

      NOW = Time.utc(2026, 12, 10, 23, 59, 30)
      Clock = Struct.new(:now)

      def actor(role) = Entities::Identity::Actor.new(user_id: 7, role:, **(role == :team ? { team_role: "admin" } : {}))
      def use_case(presences) = RecordPresence.new(presences:, policy: Policies::Analytics::RecordPresencePolicy.new, clock: Clock.new(NOW))

      test "a student's beat is written for the UTC day of now" do
        presences = FakePresences.new
        result = use_case(presences).call(actor: actor(:student))

        assert_predicate result, :success?
        assert_equal [ { user_id: 7, day: Date.new(2026, 12, 10), at: NOW } ], presences.calls
      end

      test "the team is forbidden and nothing is written" do
        presences = FakePresences.new
        result = use_case(presences).call(actor: actor(:team))

        assert_equal :forbidden, result.code
        assert_empty presences.calls
      end

      test "a visitor is forbidden" do
        presences = FakePresences.new
        assert_equal :forbidden, use_case(presences).call(actor: nil).code
        assert_empty presences.calls
      end

      test "the success carries whether a minute was added" do
        assert_equal false, use_case(FakePresences.new(result: false)).call(actor: actor(:teacher)).value
      end
    end
  end
end

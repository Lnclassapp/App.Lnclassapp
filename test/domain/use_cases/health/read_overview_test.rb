require "test_helper"

module UseCases
  module Health
    # ADR-0155 §4.4 : l'équipe lit les sept derniers jours d'heures de mesure ; tout autre compte reçoit un refus sans que rien soit lu.
    class ReadOverviewTest < ActiveSupport::TestCase
      NOW = Time.utc(2026, 12, 9, 10, 30)

      class FakeRead
        include Ports::Health::OverviewReadPort

        attr_reader :calls

        def initialize
          @calls = []
        end

        def facts(since:)
          @calls << since
          { first_sample_at: Time.utc(2026, 12, 4, 8), screens: [], requests: 200, server_errors: 1, failed_jobs: [ { class_name: "A", count: 2 } ],
            push: { "delivered" => 3 }, nightly_day: Date.new(2026, 12, 8), nightly_run_failed: false }
        end
      end

      def use_case(read = FakeRead.new) = [ ReadOverview.new(overview: read, policy: Policies::Analytics::ReadCockpitPolicy.new), read ]

      test "the team reads the figures of the last 7 days, from the hour that began seven days ago" do
        use_case, read = use_case()

        result = use_case.call(actor: Entities::Identity::Actor.new(user_id: 1, role: :team, team_role: "content"), now: NOW)

        assert_predicate result, :success?
        assert_equal [ Time.utc(2026, 12, 2, 10) ], read.calls
        overview = result.value
        assert_kind_of Entities::Health::Overview, overview
        assert_equal Time.utc(2026, 12, 2, 10), overview.since
        assert_equal [ 200, 1, 2 ], [ overview.requests, overview.server_errors, overview.failed_jobs_total ]
        assert_equal :ok, overview.nightly_status
      end

      test "a direction, a teacher, a student and a visitor are refused, and nothing is read" do
        [ Entities::Identity::Actor.new(user_id: 2, role: :school_admin), Entities::Identity::Actor.new(user_id: 3, role: :teacher),
          Entities::Identity::Actor.new(user_id: 4, role: :student), nil ].each do |actor|
          use_case, read = use_case()

          result = use_case.call(actor:, now: NOW)

          assert_equal :forbidden, result.code
          assert_empty read.calls
        end
      end

      test "the port is a contract: a reader that does not implement it fails loudly" do
        reader = Class.new { include Ports::Health::OverviewReadPort }.new

        error = assert_raises(NotImplementedError) { reader.facts(since: NOW) }

        assert_match(/#facts/, error.message)
      end
    end
  end
end

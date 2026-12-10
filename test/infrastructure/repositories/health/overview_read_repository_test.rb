require "test_helper"

module Repositories
  module Health
    # ADR-0155 §4.4 : l'adaptateur du port de lecture de « Support et santé » délègue à Queries::Health::Overview.
    class OverviewReadRepositoryTest < ActiveSupport::TestCase
      SINCE = Time.utc(2026, 12, 2, 10)

      test "it implements the port and hands the window to the query" do
        query = Class.new do
          attr_reader :since

          def call(since:)
            @since = since
            { requests: 12 }
          end
        end.new
        repository = OverviewReadRepository.new(query:)

        assert_kind_of Ports::Health::OverviewReadPort, repository
        assert_equal({ requests: 12 }, repository.facts(since: SINCE))
        assert_equal SINCE, query.since
      end

      test "by default it reads the real tables" do
        Orm::HealthSample.create!(hour: Time.utc(2026, 12, 8, 14), kind: "request", key: "teams/cockpit/features#show", count: 2, le_100: 2)

        facts = OverviewReadRepository.new.facts(since: SINCE)

        assert_equal 2, facts[:requests]
      end
    end
  end
end

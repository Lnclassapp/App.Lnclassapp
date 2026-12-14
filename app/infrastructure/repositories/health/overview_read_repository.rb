# 🔌 INFRA · Repositories::Health::OverviewReadRepository
# Rôle : adaptateur unique de OverviewReadPort ; délègue la lecture à Queries::Health::Overview
# ADR  : 0155 (§4.4)
module Repositories
  module Health
    class OverviewReadRepository
      include Ports::Health::OverviewReadPort

      def initialize(query: Queries::Health::Overview.new)
        @query = query
      end

      def facts(since:) = @query.call(since:)
    end
  end
end

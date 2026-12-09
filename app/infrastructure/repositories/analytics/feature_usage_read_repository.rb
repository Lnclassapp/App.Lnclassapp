# 🔌 INFRA · Repositories::Analytics::FeatureUsageReadRepository
# Rôle : adaptateur unique de FeatureUsageReadPort ; délègue les trois lectures à FeatureUsageQuery
# ADR  : XXXX (événements d'usage v2) §4.2
module Repositories
  module Analytics
    class FeatureUsageReadRepository
      include Ports::Analytics::FeatureUsageReadPort

      def initialize(query: Queries::Analytics::FeatureUsageQuery.new)
        @query = query
      end

      def adoption(segment:, from:, to:) = @query.adoption(segment:, from:, to:)

      def retention_s4(segment:, week:) = @query.retention_s4(segment:, week:)

      def interest(from:, to:) = @query.interest(from:, to:)
    end
  end
end

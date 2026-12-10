# 🔌 INFRA · Repositories::Analytics::UserUsageReadRepository
# Rôle : adaptateur de UserUsageReadPort ; délègue la liste, les 10 à appeler et les filtres à UserUsageQuery (la fiche et les actions : Lot C)
# ADR  : XXXX (temps passé et suivi des entretiens)
module Repositories
  module Analytics
    class UserUsageReadRepository
      include Ports::Analytics::UserUsageReadPort

      def initialize(query: Queries::Analytics::UserUsageQuery.new)
        @query = query
      end

      def page(role:, filters:, page:, today:, per: 50) = @query.page(role:, filters:, page:, today:, per:)

      def call_candidates(role:, today:, per_reason: 50) = @query.call_candidates(role:, today:, per_reason:)

      def schools(role:) = @query.schools(role:)

      def classrooms(school_public_id:) = @query.classrooms(school_public_id:)

      def measured_since = @query.measured_since
    end
  end
end

# 🔌 INFRA · Repositories::Analytics::UserUsageReadRepository
# Rôle : adaptateur de UserUsageReadPort ; délègue la liste, les 10 à appeler et les filtres à UserUsageQuery (la fiche et les derniers faits d'une personne)
# ADR  : XXXX (temps passé et suivi des entretiens)
module Repositories
  module Analytics
    class UserUsageReadRepository
      include Ports::Analytics::UserUsageReadPort

      def initialize(query: Queries::Analytics::UserUsageQuery.new)
        @query = query
      end

      def page(role:, filters:, page:, today:, per: 50) = @query.page(role:, filters:, page:, today:, per:)

      def find(public_id:, today:) = @query.find(public_id:, today:)

      def recent_events(user_id:, limit: 30) = @query.recent_events(user_id:, limit:)

      def call_candidates(role:, today:, per_reason: 50) = @query.call_candidates(role:, today:, per_reason:)

      def schools(role:) = @query.schools(role:)

      def classrooms(school_public_id:) = @query.classrooms(school_public_id:)

      def measured_since = @query.measured_since
    end
  end
end

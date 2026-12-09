# 🔌 INFRA · Repositories::Analytics::CockpitReadRepository
# Rôle : adaptateur unique de CockpitReadPort ; relaie chaque lecture à Queries::Analytics::CockpitQuery
# ADR  : XXXX (événements d'usage v2) §4.3.5
module Repositories
  module Analytics
    class CockpitReadRepository
      include Ports::Analytics::CockpitReadPort

      def initialize(query: Queries::Analytics::CockpitQuery.new)
        @query = query
      end

      def activation(weeks:) = @query.activation(weeks:)

      def retention(weeks:) = @query.retention(weeks:)

      def active_classes(weeks:) = @query.active_classes(weeks:)

      def inflow(week:) = @query.inflow(week:)
    end
  end
end

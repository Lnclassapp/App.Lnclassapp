# 🔌 INFRA · Repositories::Analytics::SchoolHealthReadRepository
# Rôle : adaptateur unique de SchoolHealthReadPort ; délègue à la query (rendu serveur, agrégats déjà calculés)
# ADR  : XXXX (événements d'usage v2) §4.3.5
module Repositories
  module Analytics
    class SchoolHealthReadRepository
      include Ports::Analytics::SchoolHealthReadPort

      def initialize(query: Queries::Analytics::SchoolHealthQuery.new)
        @query = query
      end

      def schools(week:) = @query.call(week:)
    end
  end
end

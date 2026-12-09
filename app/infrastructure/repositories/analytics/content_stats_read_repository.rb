# 🔌 INFRA · Repositories::Analytics::ContentStatsReadRepository
# Rôle : adaptateur unique de ContentStatsReadPort ; délègue à la query (exercices à corriger, indicateurs, couverture), plus les libellés du tableau de couverture
# ADR  : XXXX (événements d'usage v2) §4.2
module Repositories
  module Analytics
    class ContentStatsReadRepository
      include Ports::Analytics::ContentStatsReadPort

      def initialize(query: Queries::Analytics::ContentStatsQuery.new)
        @query = query
      end

      def weak_exercises(from:, to:, limit:) = @query.weak_exercises(from:, to:, limit:)

      def totals(from:, to:) = @query.totals(from:, to:)

      def coverage(from:, to:) = @query.coverage(from:, to:)

      # Hors port : niveaux et matières dans l'ordre du programme, pour nommer les lignes et les colonnes de la couverture.
      def labels = @query.labels
    end
  end
end

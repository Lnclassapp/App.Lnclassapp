# 🔌 INFRA · Repositories::Analytics::RetentionReadRepository
# Rôle : adaptateur unique de RetentionReadPort ; traduit les lignes de WeeklyRetentionQuery en cohortes du domaine
# ADR  : XXXX (événements d'usage v2) §4.3.5
module Repositories
  module Analytics
    class RetentionReadRepository
      include Ports::Analytics::RetentionReadPort

      def initialize(query: Queries::Analytics::WeeklyRetentionQuery.new)
        @query = query
      end

      def cohorts(population:, as_of:, split: :all)
        rows = @query.cohorts(population:, as_of:, split:)
        rows.group_by { it[:segment] }.transform_values do |segment_rows|
          segment_rows.sort_by { it[:cohort] }.map do |row|
            Entities::Analytics::CohortRetention.new(monday: row[:cohort], size: row[:size], actives: row[:steps])
          end
        end
      end
    end
  end
end

# 🔌 INFRA · Repositories::Analytics::AarrrReadRepository
# Rôle : adaptateur unique de AarrrReadPort ; relaie chaque lecture à la requête du Lot F (aarrr, cohortes, établissements)
# ADR  : XXXX (journal d'événements)
module Repositories
  module Analytics
    # Les trois requêtes du Lot F (Queries::Analytics::AarrrQuery, CohortQuery, SchoolTableQuery) portent les méthodes du port,
    # mêmes arguments nommés : le Lot F les implémente, il ne change ni ce relais ni le port.
    class AarrrReadRepository
      include Ports::Analytics::AarrrReadPort

      def initialize(aarrr: Queries::Analytics::AarrrQuery.new, cohorts: Queries::Analytics::CohortQuery.new,
                     schools: Queries::Analytics::SchoolTableQuery.new)
        @aarrr = aarrr
        @cohorts = cohorts
        @schools = schools
      end

      def tiles(from:, to:, population: :students, school_id: nil, classroom_id: nil)
        @aarrr.tiles(from:, to:, population:, school_id:, classroom_id:)
      end

      def funnel(from:, to:, school_id: nil, classroom_id: nil)
        @aarrr.funnel(from:, to:, school_id:, classroom_id:)
      end

      def funnel_by_class(step:, from:, to:, school_id: nil, classroom_id: nil)
        @aarrr.funnel_by_class(step:, from:, to:, school_id:, classroom_id:)
      end

      def cohorts(grain:, from:, to:, step: nil, population: :students, school_id: nil, classroom_id: nil)
        @cohorts.cohorts(grain:, from:, to:, step:, population:, school_id:, classroom_id:)
      end

      def schools(from:, to:, sort: :active_7d, page: 1, population: :students)
        @schools.schools(from:, to:, sort:, page:, population:)
      end
    end
  end
end

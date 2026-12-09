# 🔌 INFRA · Repositories::Analytics::AarrrReadRepository
# Rôle : adaptateur de AarrrReadPort ; relaie l'entonnoir des élèves à Queries::Analytics::AarrrQuery
# ADR  : XXXX (journal d'événements)
module Repositories
  module Analytics
    class AarrrReadRepository
      include Ports::Analytics::AarrrReadPort

      def initialize(aarrr: Queries::Analytics::AarrrQuery.new)
        @aarrr = aarrr
      end

      def funnel(from:, to:, school_id: nil, classroom_id: nil)
        @aarrr.funnel(from:, to:, school_id:, classroom_id:)
      end
    end
  end
end

# 🔌 INFRA · Repositories::Analytics::TeacherFunnelReadRepository
# Rôle : adaptateur unique de TeacherFunnelReadPort ; relaie à la requête de l'entonnoir enseignant
# ADR  : XXXX (événements d'usage v2) §4.3.5
module Repositories
  module Analytics
    class TeacherFunnelReadRepository
      include Ports::Analytics::TeacherFunnelReadPort

      def initialize(query: Queries::Analytics::TeacherFunnelQuery.new)
        @query = query
      end

      def funnel(week:) = @query.funnel(week:)
    end
  end
end

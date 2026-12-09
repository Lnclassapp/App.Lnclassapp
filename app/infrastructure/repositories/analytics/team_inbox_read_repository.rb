# 🔌 INFRA · Repositories::Analytics::TeamInboxReadRepository
# Rôle : adaptateur unique de TeamInboxReadPort ; relaie chaque lecture à Queries::Analytics::TeamInboxQuery, « À traiter » limité aux sortes que le lecteur peut traiter
# ADR  : XXXX (événements d'usage v2) §4.3.5
module Repositories
  module Analytics
    class TeamInboxReadRepository
      include Ports::Analytics::TeamInboxReadPort

      # kinds : les sortes de ligne que le lecteur a le droit de traiter (la delivery les déduit des policies) ; toutes par défaut.
      def initialize(query: Queries::Analytics::TeamInboxQuery.new, kinds: Entities::Analytics::InboxItem::KINDS)
        @query = query
        @kinds = kinds
      end

      def pending_items(limit:) = @query.pending_items(limit:, kinds: @kinds)

      def signups_on(date:) = @query.signups_on(date:)

      def learners_between(from:, to:) = @query.learners_between(from:, to:)

      def at_risk_schools_count(week:) = @query.at_risk_schools_count(week:)
    end
  end
end

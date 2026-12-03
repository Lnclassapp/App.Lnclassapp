# 🔌 INFRA · Repositories::Analytics::EventLogRepository
# Rôle : écrit le journal d'événements ; savepoint + ON CONFLICT DO NOTHING ; un échec est signalé, jamais propagé au geste
# ADR  : XXXX (journal d'événements)
module Repositories
  module Analytics
    class EventLogRepository
      include Ports::Analytics::EventLogPort

      DEDUP_INDEX = "index_analytics_events_on_name_and_dedup_key".freeze

      # Écart assumé à « pas d'échec avalé » (ADR §4.4) : borné à cet adaptateur, signalé, testé.
      def record(event:)
        insert([ event ])
        true
      rescue StandardError => e
        Rails.error.report(e, handled: true, severity: :error, context: { event: event.name, user_id: event.user_id, dedup_key: event.dedup_key })
        false
      end

      def record_many(events:)
        return 0 if events.empty?

        insert(events)
      end

      private

      # Le savepoint (requires_new) protège la transaction du geste d'une erreur SQL.
      def insert(events)
        rows = events.map { row(it) }
        Orm::AnalyticsEvent.transaction(requires_new: true) do
          Orm::AnalyticsEvent.insert_all(rows, unique_by: DEDUP_INDEX).length
        end
      end

      def row(event)
        { name: event.name, user_id: event.user_id, visitor_id: event.visitor_id, role: event.role, school_id: event.school_id,
          classroom_id: event.classroom_id, occurred_at: event.occurred_at, occurred_on: event.occurred_on,
          properties: event.properties, dedup_key: event.dedup_key, backfilled: event.backfilled }
      end
    end
  end
end

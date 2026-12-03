# 🔌 INFRA · Queries::Analytics::RevisionReportQuery
# Rôle : lit le parcours invité dans le journal et compte les visiteurs revenus après un lien WhatsApp.
# ADR : 0152, 0151
module Queries
  module Analytics
    class RevisionReportQuery
      EVENTS = [ "visit_landed", *Entities::Analytics::Event::REVISION_EVENTS ].freeze
      PLACEMENTS = %w[sheet result print unknown].freeze
      Result = Data.define(:metrics, :clicks, :whatsapp_returns)

      def call(from:, to:, source: nil, campaign_id: nil, notion_id: nil, publication: nil)
        rows = Orm::AnalyticsEvent.where(name: EVENTS, occurred_on: from..to)
                                  .where("properties ? 'campaign_id'")
                                  .where.not(visitor_id: nil)
        rows = rows.where("properties->>'source' = ?", source) if source
        rows = rows.where("properties->>'campaign_id' = ?", campaign_id) if campaign_id
        rows = rows.where("properties->>'notion_id' = ?", notion_id.to_s) if notion_id
        rows = rows.where("properties->>'publication' = ?", publication) if publication

        groups = rows.group(:name, Arel.sql("properties->>'placement'"))
                     .pluck(:name, Arel.sql("properties->>'placement'"), Arel.sql("COUNT(*)"), Arel.sql("COUNT(DISTINCT visitor_id)"))
        metrics = groups.reject { it[0] == "whatsapp_group_clicked" }.to_h { |name, _placement, events, visitors| [ name, { events:, visitors: } ] }
        clicks = groups.select { it[0] == "whatsapp_group_clicked" }.to_h { |_, placement, events, _| [ placement, events ] }
        Result.new(metrics:, clicks:, whatsapp_returns: whatsapp_returns(rows))
      end

      private

      def whatsapp_returns(rows)
        rows.where(name: "notion_practice_completed").where("properties->>'source' = 'whatsapp'").where(<<~SQL).distinct.count(:visitor_id)
          EXISTS (
            SELECT 1 FROM analytics_events current_sheet
            JOIN analytics_events prior ON prior.visitor_id = current_sheet.visitor_id
            WHERE current_sheet.name = 'revision_sheet_opened'
              AND current_sheet.visitor_id = analytics_events.visitor_id
              AND current_sheet.properties->>'journey_id' = analytics_events.properties->>'journey_id'
              AND current_sheet.occurred_at <= analytics_events.occurred_at
              AND prior.name = 'revision_sheet_opened'
              AND prior.properties->>'notion_id' <> analytics_events.properties->>'notion_id'
              AND (prior.occurred_at, prior.id) < (current_sheet.occurred_at, current_sheet.id)
          )
        SQL
      end
    end
  end
end

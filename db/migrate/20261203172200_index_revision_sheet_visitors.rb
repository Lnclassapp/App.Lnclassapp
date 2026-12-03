# ADR-0152 : retrouve l'antériorité d'une fiche par visiteur sans parcourir tout le journal.
class IndexRevisionSheetVisitors < ActiveRecord::Migration[8.1]
  disable_ddl_transaction!

  def change
    add_index :analytics_events, %i[visitor_id occurred_at id], where: "name = 'revision_sheet_opened'",
              name: "index_analytics_events_revision_visitor", algorithm: :concurrently
  end
end

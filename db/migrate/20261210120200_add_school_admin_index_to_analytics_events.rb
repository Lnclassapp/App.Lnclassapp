# Cockpit « Activité », Lot 0 (ADR « agrégat d'activité quotidienne » §4.1) : index partiel des faits de direction (rares : quelques Ko),
# pour le cumul nocturne et le jour en cours. Créé sans verrou d'écriture sur le journal.
class AddSchoolAdminIndexToAnalyticsEvents < ActiveRecord::Migration[8.1]
  disable_ddl_transaction!

  def change
    add_index :analytics_events, %i[occurred_on user_id], where: "role = 'school_admin'", name: "index_analytics_events_school_admin_on_day",
                                                         algorithm: :concurrently
  end
end

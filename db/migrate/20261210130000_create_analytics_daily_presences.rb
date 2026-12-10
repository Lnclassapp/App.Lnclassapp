# Chantier utilisateurs-et-entretiens, Lot 0 (ADR « temps passé et suivi des entretiens ») : une ligne = les secondes d'un utilisateur un jour.
# Effacée avec le compte (clé étrangère en cascade) et purgée après 90 jours.
class CreateAnalyticsDailyPresences < ActiveRecord::Migration[8.1]
  def change
    create_table :analytics_daily_presences do |t|
      t.references :user, null: false, foreign_key: { on_delete: :cascade }, index: false
      t.date :day, null: false
      t.integer :seconds, null: false, default: 0
      t.datetime :last_beat_at, null: false
      t.index %i[user_id day], unique: true, name: "index_analytics_daily_presences_on_user_id_and_day"
      t.index :day, name: "index_analytics_daily_presences_on_day"
      t.check_constraint "seconds BETWEEN 0 AND 86400", name: "analytics_daily_presences_seconds_range"
    end
  end
end

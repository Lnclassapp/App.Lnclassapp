# Pilotage produit, Lot 0 (ADR « événements d'usage v2 » §4.3.5) : une ligne = un utilisateur actif une semaine scolaire.
# Recalculable depuis le journal (Queries::Analytics::RollupWeeklyActives) ; sans clé étrangère, comme le journal (ADR-0151),
# mais effacée avec le compte (UseCases::Identity::AnonymizeUser).
class CreateAnalyticsWeeklyActives < ActiveRecord::Migration[8.1]
  def change
    create_table :analytics_weekly_actives do |t|
      t.date :week_start, null: false
      t.bigint :user_id, null: false
      t.string :role, limit: 16, null: false
      t.bigint :school_id
      t.bigint :classroom_id
      t.index %i[week_start role user_id school_id classroom_id], name: "index_analytics_weekly_actives_on_key", unique: true, nulls_not_distinct: true
      t.index %i[week_start role], name: "index_analytics_weekly_actives_on_week_start_and_role"
      t.index %i[role user_id], name: "index_analytics_weekly_actives_on_role_and_user_id"
      t.check_constraint "role IN ('student', 'teacher')", name: "analytics_weekly_actives_role_values"
    end
  end
end

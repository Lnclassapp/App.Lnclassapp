# Chantier dashboard-aarrr, Lot 0 (ADR journal d'événements §4.1) : le journal d'usage, en ajout seul, sans clé étrangère
# (il survit à la suppression d'un compte) ni partitionnement (l'unicité (name, dedup_key) court entre les jours).
class CreateAnalyticsEvents < ActiveRecord::Migration[8.1]
  NAMES = %w[visit_landed signup_started signup_completed classroom_joined login_succeeded lesson_read exercise_started exercise_completed class_created assignment_created active_day app_opened pwa_installed push_sent push_opened share_clicked invite_opened referral_signup card_activated card_cancelled remittance_recorded].freeze

  def change
    create_table :analytics_events do |t|
      t.string :name, limit: 32, null: false
      t.bigint :user_id
      t.uuid :visitor_id
      t.string :role, limit: 16
      t.bigint :school_id
      t.bigint :classroom_id
      t.datetime :occurred_at, null: false
      t.date :occurred_on, null: false
      t.jsonb :properties, null: false, default: {}
      t.string :dedup_key, limit: 80
      t.boolean :backfilled, null: false, default: false
    end

    add_check_constraint :analytics_events, "name IN (#{NAMES.map { "'#{it}'" }.join(", ")})", name: "analytics_events_name_values"
    add_check_constraint :analytics_events, "role IS NULL OR role IN ('student', 'teacher', 'school_admin', 'team')",
                         name: "analytics_events_role_values"
    add_index :analytics_events, %i[name dedup_key], unique: true, where: "dedup_key IS NOT NULL"
    add_index :analytics_events, %i[name occurred_on]
    add_index :analytics_events, %i[user_id name occurred_on], where: "user_id IS NOT NULL"
    add_index :analytics_events, :occurred_at, using: :brin
  end
end

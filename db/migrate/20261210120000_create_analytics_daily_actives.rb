# Cockpit « Activité », Lot 0 (ADR « agrégat d'activité quotidienne » §4.1) : DAU, WAU, MAU et trois séries horaires cumulées par jour, rôle et établissement.
# Table neuve, réécrite par le cumul nocturne (rejouable) ; sans clé étrangère, comme le journal (ADR-0151) ; aucune donnée personnelle.
class CreateAnalyticsDailyActives < ActiveRecord::Migration[8.1]
  ZEROS = ([ 0 ] * 24).freeze

  def change
    create_table :analytics_daily_actives do |t|
      t.date :day, null: false
      t.string :role, limit: 16, null: false
      t.bigint :school_id
      t.boolean :all_schools, null: false, default: false
      t.integer :dau, null: false, default: 0
      t.integer :wau, null: false, default: 0
      t.integer :mau, null: false, default: 0
      t.integer :actives_by_hour, array: true, null: false, default: ZEROS
      t.integer :signups_by_hour, array: true, null: false, default: ZEROS
      t.integer :exercises_by_hour, array: true, null: false, default: ZEROS
      t.index %i[day role school_id all_schools], name: "index_analytics_daily_actives_on_key", unique: true, nulls_not_distinct: true
      t.index %i[all_schools role day], name: "index_analytics_daily_actives_on_all_schools_and_role_and_day"
      t.index %i[school_id role day], name: "index_analytics_daily_actives_on_school_id_and_role_and_day"
      t.check_constraint "role IN ('student', 'teacher', 'school_admin')", name: "analytics_daily_actives_role_values"
    end
  end
end

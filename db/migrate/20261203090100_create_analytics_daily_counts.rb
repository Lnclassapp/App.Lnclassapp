# Chantier dashboard-aarrr, Lot 0 (ADR journal d'événements §4.2) : agrégats quotidiens, réécrits par le rollup de 1 h 10.
class CreateAnalyticsDailyCounts < ActiveRecord::Migration[8.1]
  def change
    create_table :analytics_daily_counts do |t|
      t.date :day, null: false
      t.string :name, limit: 32, null: false
      t.string :role, limit: 16
      t.bigint :school_id
      t.bigint :classroom_id
      t.string :source, limit: 24
      t.integer :events, null: false, default: 0
      t.integer :users, null: false, default: 0
    end

    add_index :analytics_daily_counts, %i[day name role school_id classroom_id source], unique: true, nulls_not_distinct: true,
                                                                                         name: "index_analytics_daily_counts_on_key"
    add_index :analytics_daily_counts, %i[name day]
  end
end

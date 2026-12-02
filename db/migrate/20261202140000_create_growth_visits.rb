class CreateGrowthVisits < ActiveRecord::Migration[8.1]
  def change
    create_table :growth_visits do |t|
      t.string :source, null: false, limit: 24
      t.string :campaign, limit: 64
      t.references :student, index: { unique: true }, foreign_key: { to_table: :users, on_delete: :nullify }
      t.datetime :created_at, null: false
      t.index :created_at
    end
  end
end

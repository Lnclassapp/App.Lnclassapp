# Pilotage produit, Lot 0 : les vacances scolaires du référentiel, saisies par l'équipe, lues par le Cockpit (UDR « cockpit »).
class CreateSchoolHolidays < ActiveRecord::Migration[8.1]
  def change
    create_table :school_holidays do |t|
      t.string :public_id, limit: 14, null: false, index: { unique: true }
      t.date :starts_on, null: false
      t.date :ends_on, null: false
      t.string :label, limit: 60, null: false
      t.timestamps
      t.index :starts_on
      t.check_constraint "ends_on >= starts_on", name: "school_holidays_ends_on_not_before_starts_on"
    end
  end
end

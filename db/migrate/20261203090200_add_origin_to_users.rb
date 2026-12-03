# Chantier dashboard-aarrr, Lot 0 (ADR attribution au premier contact §4) : l'origine, écrite une fois à l'inscription.
# Ajout seul : rien n'est supprimé ni recopié (conventions §7).
class AddOriginToUsers < ActiveRecord::Migration[8.1]
  def change
    change_table :users, bulk: true do |t|
      t.string :origin_source, limit: 24
      t.string :origin_campaign, limit: 64
      t.uuid :origin_visitor_id
      t.datetime :origin_seen_at
    end
  end
end

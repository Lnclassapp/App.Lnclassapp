# ADR-0152 : une demande de fiche par campagne et numéro normalisé, hors du journal d'événements.
class CreateRevisionCampaignContacts < ActiveRecord::Migration[8.1]
  def change
    create_table :revision_campaign_contacts do |t|
      t.references :revision_campaign, null: false, foreign_key: { on_delete: :restrict }, index: false
      t.string :phone, limit: 10, null: false
      t.datetime :created_at, null: false
      t.index %i[revision_campaign_id phone], unique: true, name: "index_revision_campaign_contacts_on_campaign_and_phone"
    end

    add_check_constraint :revision_campaign_contacts, "phone ~ '^0[157][0-9]{8}$'", name: "revision_campaign_contacts_phone_format"
  end
end

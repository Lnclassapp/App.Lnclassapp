# Chantier mp-fiches-invitees, lot 0 (ADR-0152) : une campagne de fiche invitée désigne une notion publiée par une adresse
# courte unique (jamais libérée, même campagne fermée), et garde l'historique de ses groupes WhatsApp (le dernier est servi).
# Une notion supprimée (leçon supprimée ou réécrite) ne bloque rien : la campagne perd sa notion, devient introuvable et garde son adresse.
class CreateRevisionCampaigns < ActiveRecord::Migration[8.1]
  def change
    create_table :revision_campaigns do |t|
      t.string :public_id, limit: 14, null: false
      t.references :essential, foreign_key: { on_delete: :nullify }
      t.string :short_path, limit: 40, null: false
      t.string :status, limit: 16, null: false, default: "draft"
      t.references :author, null: false, foreign_key: { to_table: :users, on_delete: :restrict }
      t.datetime :published_at
      t.timestamps
      t.index :public_id, unique: true
      t.index :short_path, unique: true
    end
    add_check_constraint :revision_campaigns, "status IN ('draft', 'active', 'closed')", name: "revision_campaigns_status_values"
    add_check_constraint :revision_campaigns, "short_path ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?$'", name: "revision_campaigns_short_path_format"

    create_table :revision_campaign_destinations do |t|
      t.string :public_id, limit: 14, null: false
      t.references :revision_campaign, null: false, foreign_key: { on_delete: :restrict }, index: false
      t.string :url, limit: 255, null: false
      t.references :author, null: false, foreign_key: { to_table: :users, on_delete: :restrict }
      t.datetime :created_at, null: false
      t.index :public_id, unique: true
      t.index %i[revision_campaign_id id], name: "index_revision_campaign_destinations_on_campaign"
    end
    add_check_constraint :revision_campaign_destinations, "url ~ '^https://chat[.]whatsapp[.]com/[A-Za-z0-9]+$'",
                         name: "revision_campaign_destinations_url_format"
  end
end

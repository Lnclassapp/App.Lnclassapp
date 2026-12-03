# 🧠 DOMAINE · Entities::Catalog::RevisionCampaign
# Rôle : campagne de fiche invitée : une notion, une adresse courte, un état (préparation, ouverte, fermée) et son groupe WhatsApp actif
# ADR  : 0152
module Entities
  module Catalog
    # available : la notion et sa leçon sont publiées. course_slug / notion_slug : leurs adresses, pour lire la fiche.
    # destination_id / destination_url : le groupe WhatsApp servi.
    RevisionCampaign = Data.define(:id, :public_id, :short_path, :status, :published_at, :essential_id, :notion_name,
                                   :course_name, :level_name, :course_slug, :notion_slug, :available, :destination_id,
                                   :destination_url) do
      def active? = status == "active"
      def draft? = status == "draft"
      # Une adresse publiée une fois reste celle de la campagne.
      def path_editable? = published_at.nil?
      # Ouverte au public : ouverte par l'équipe, sa notion et sa leçon publiées.
      def open_to_guests? = active? && available
    end
  end
end

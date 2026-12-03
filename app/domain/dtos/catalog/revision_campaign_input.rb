# 🧠 DOMAINE · Dtos::Catalog::RevisionCampaignInput
# Rôle : saisie de l'équipe pour une campagne : notion (slug), adresse courte (vide : la prochaine rN) et invitation WhatsApp
# ADR  : 0152 · UDR : 0191 (configuration de la campagne côté équipe)
module Dtos
  module Catalog
    class RevisionCampaignInput
      include ActiveModel::Model
      include ActiveModel::Attributes

      attribute :notion, :string
      attribute :short_path, :string
      attribute :whatsapp_url, :string

      validate :short_path_format, if: -> { short_path.present? }
      validate :whatsapp_format

      def short_path = Entities::Catalog::RevisionShortPath.normalize(super)
      def invite = Entities::Catalog::WhatsappInvite.normalize(whatsapp_url)

      private

      def short_path_format
        error = Entities::Catalog::RevisionShortPath.error(short_path)
        errors.add(:short_path, error) if error
      end

      def whatsapp_format
        errors.add(:whatsapp_url, whatsapp_url.blank? ? :blank : :invalid) if invite.nil?
      end
    end
  end
end

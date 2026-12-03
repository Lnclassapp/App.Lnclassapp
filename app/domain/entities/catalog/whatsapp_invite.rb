# 🧠 DOMAINE · Entities::Catalog::WhatsappInvite
# Rôle : invitation à un groupe WhatsApp : HTTPS vers chat.whatsapp.com seulement, remise sous sa forme canonique
# ADR  : 0152 (destination WhatsApp)
require "uri"

module Entities
  module Catalog
    module WhatsappInvite
      HOST = "chat.whatsapp.com"
      CODE = /\A[A-Za-z0-9]{10,40}\z/

      # → "https://chat.whatsapp.com/<code>" | nil (toute autre adresse : autre hôte, HTTP, port, identifiant, chemin)
      def self.normalize(raw)
        uri = URI.parse(raw.to_s.strip)
        return unless uri.is_a?(URI::HTTPS) && uri.host&.downcase == HOST && uri.userinfo.nil? && uri.port == 443

        code = uri.path.to_s.delete_prefix("/")
        "https://#{HOST}/#{code}" if code.match?(CODE)
      rescue URI::Error
        nil
      end
    end
  end
end

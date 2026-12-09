# 🧠 DOMAINE · Entities::Analytics::Feature
# Rôle : liste fermée des sept fonctionnalités mesurées par l'écran « Fonctionnalités » du Cockpit ; Ruby pur
# ADR  : XXXX (événements d'usage v2) §4.2 · UDR : XXXX (cockpit de l'équipe) § Fonctionnalités
module Entities
  module Analytics
    module Feature
      ALL = %i[assignments practice revision_sheets study_rooms offline_copies notifications announcements].freeze

      # Une clé de la liste, en symbole ou en texte ; tout le reste (nil, tableau) est refusé.
      def self.valid?(key) = (key.is_a?(Symbol) || key.is_a?(String)) && ALL.include?(key.to_sym)
    end
  end
end

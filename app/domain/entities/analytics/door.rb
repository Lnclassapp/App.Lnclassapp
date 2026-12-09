# 🧠 DOMAINE · Entities::Analytics::Door
# Rôle : liste fermée des portes « Bientôt disponible » de l'écran « Fonctionnalités » (valeurs de la propriété `feature` de `feature_interest`) ; Ruby pur
# ADR  : XXXX (événements d'usage v2) §4.2 · UDR : XXXX (cockpit de l'équipe) § Fonctionnalités
module Entities
  module Analytics
    # S'abonner, Littera, Composa, Devoirs CI.
    module Door
      ALL = %w[subscribe littera composa homework_ci].freeze

      def self.valid?(key) = key.is_a?(String) && ALL.include?(key)
    end
  end
end

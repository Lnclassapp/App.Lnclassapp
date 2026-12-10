# 🧠 DOMAINE · Entities::Analytics::UserSegments
# Rôle : les cinq segments de l'onglet « Utilisateurs » du Cockpit et leurs seuils figés (jours actifs sur 30 j, fenêtres en jours)
# ADR  : XXXX (temps passé et suivi des entretiens) · UDR : XXXX (onglet « Utilisateurs » du Cockpit)
module Entities
  module Analytics
    module UserSegments
      SEGMENTS = %i[new_7d active inactive_14d never_active heavy].freeze
      # Gros utilisateur : au moins 10 jours actifs sur les 30 derniers.
      HEAVY_DAYS = 10
      # Actif : vu dans les 7 derniers jours.
      ACTIVE_WINDOW = 7
      # Inactif : pas vu depuis 14 jours ou plus.
      INACTIVE_AFTER = 14
      # Nouveau : inscrit dans les 7 derniers jours.
      NEW_WINDOW = 7
      # Jamais activé : inscrit il y a 90 jours au plus et jamais vu actif.
      NEVER_ACTIVE_MAX_AGE = 90
      # Faits écrits au nom d'une personne sans qu'elle ait rien fait (notification envoyée) : ils ne font pas un jour actif.
      PASSIVE_EVENTS = %w[push_sent].freeze

      module_function

      # Texte du navigateur → segment connu, ou nil (inconnu, vide, pas un texte).
      def parse(text)
        return nil unless text.is_a?(String)

        SEGMENTS.find { |segment| segment.to_s == text }
      end
    end
  end
end

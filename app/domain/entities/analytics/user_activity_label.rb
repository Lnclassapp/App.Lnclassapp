# 🧠 DOMAINE · Entities::Analytics::UserActivityLabel
# Rôle : table fermée nom du fait → clé de traduction de la fiche d'une personne ; `active_day` (un marqueur) est masqué, un nom inconnu devient « other »
# ADR  : XXXX (temps passé et suivi des entretiens) · UDR : XXXX (onglet « Utilisateurs » du Cockpit) §3 fiche
module Entities
  module Analytics
    module UserActivityLabel
      HIDDEN = %w[active_day].freeze
      OTHER = "other".freeze

      module_function

      # → String (clé sous `teams.cockpit.users.activity.labels`) | nil (fait masqué)
      def key(name)
        return nil if HIDDEN.include?(name)

        Event::NAMES.include?(name) ? name : OTHER
      end
    end
  end
end

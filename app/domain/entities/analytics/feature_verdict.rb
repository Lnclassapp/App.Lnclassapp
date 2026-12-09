# 🧠 DOMAINE · Entities::Analytics::FeatureVerdict
# Rôle : le verdict d'une fonctionnalité (Cœur, Pousser, Améliorer, Trop tôt) calculé par une règle écrite ici, jamais à l'œil ; Ruby pur
# ADR  : XXXX (événements d'usage v2) §4.2 · UDR : XXXX (cockpit de l'équipe) § Fonctionnalités · seuils réversibles : à relire avec les premiers chiffres réels
module Entities
  module Analytics
    module FeatureVerdict
      ALL = %i[core push improve too_early].freeze
      # Adoption (% des actifs du segment qui l'ont utilisée) à partir de laquelle une fonctionnalité est installée.
      CORE_ADOPTION = 40.0
      # Rétention S+4 (% des utilisateurs de la cohorte revenus quatre semaines plus tard) à partir de laquelle ceux qui l'essaient reviennent.
      RETENTION_FLOOR = 30.0
      # Actifs du segment en dessous desquels aucun verdict n'est sérieux.
      MIN_BASE = 30

      module_function

      # adoption, retention : pourcentages de 0 à 100 ou nil ; base : actifs du segment. → un symbole de ALL, ou nil sans adoption mesurée.
      #   Trop tôt : moins de MIN_BASE actifs, ou aucune rétention S+4 (cohorte de moins de 4 semaines).
      #   Cœur     : adoption ≥ CORE_ADOPTION et rétention ≥ RETENTION_FLOOR.
      #   Pousser  : rétention ≥ RETENTION_FLOOR mais adoption sous CORE_ADOPTION (ceux qui l'essaient reviennent, trop peu l'essaient).
      #   Améliorer: rétention sous RETENTION_FLOOR, quelle que soit l'adoption (ceux qui l'essaient ne reviennent pas).
      def call(adoption:, retention:, base:)
        return nil if adoption.nil? || base.nil?
        return :too_early if base < MIN_BASE || retention.nil?
        return :improve if retention < RETENTION_FLOOR

        adoption >= CORE_ADOPTION ? :core : :push
      end
    end
  end
end

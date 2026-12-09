# 🧠 DOMAINE · Ports::Analytics::SchoolHealthReadPort
# Rôle : contrat de lecture de la santé des établissements pour l'onglet « Établissements » du Cockpit
# ADR  : XXXX (événements d'usage v2) §4.3.5 · UDR : XXXX (cockpit de l'équipe)
module Ports
  module Analytics
    module SchoolHealthReadPort
      # `week` : Entities::Analytics::SchoolWeek. Établissements actifs entre S-4 et S, triés par risque (à risque, stable, en croissance ; baisse la plus forte d'abord).
      # → [{ school_id:, public_id:, name:, drena:, series: [élèves S-4..S], trend: Entities::Analytics::SchoolTrend,
      #      teachers_active:, teachers_total:, classes_active:, classes_total: }]
      def schools(week:)
        raise NotImplementedError, "#{self.class} doit implémenter #schools"
      end
    end
  end
end

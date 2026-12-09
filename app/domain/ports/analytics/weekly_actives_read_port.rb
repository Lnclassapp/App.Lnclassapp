# 🧠 DOMAINE · Ports::Analytics::WeeklyActivesReadPort
# Rôle : contrat de lecture de l'agrégat hebdomadaire des actifs (élèves apprenants, enseignants actifs), gelé pour les lots A à D du Cockpit
# ADR  : XXXX (événements d'usage v2) §4.3.5 · UDR : XXXX (cockpit de l'équipe)
module Ports
  module Analytics
    # `week` : Entities::Analytics::SchoolWeek ; `school_id` : Integer ou nil (tous les établissements).
    # Un utilisateur actif dans plusieurs classes d'une semaine ne compte qu'une fois.
    module WeeklyActivesReadPort
      # Élèves apprenants de la semaine (au moins un exercice terminé). → Integer
      def learners(week:, school_id: nil)
        raise NotImplementedError, "#{self.class} doit implémenter #learners"
      end

      # Enseignants actifs de la semaine (règle : Entities::Analytics::CockpitRules::TEACHER_ACTIVITY). → Integer
      def teachers(week:, school_id: nil)
        raise NotImplementedError, "#{self.class} doit implémenter #teachers"
      end

      # `role` : :student ou :teacher ; `weeks` : [Entities::Analytics::SchoolWeek]. → { Date (lundi) => Integer }, une clé par semaine demandée
      def series(role:, weeks:)
        raise NotImplementedError, "#{self.class} doit implémenter #series"
      end

      # Heure de fin du dernier cumul quotidien (le lendemain du dernier jour agrégé), ou nil sans cumul. → Time | nil
      def rolled_up_at
        raise NotImplementedError, "#{self.class} doit implémenter #rolled_up_at"
      end
    end
  end
end

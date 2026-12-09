# 🧠 DOMAINE · Ports::Analytics::CockpitReadPort
# Rôle : contrat de lecture des leviers du Cockpit (élèves activés, rétention S+1, classes actives, inscrits par source, cartes activées)
# ADR  : XXXX (événements d'usage v2) §4.3.5 · UDR : XXXX (cockpit de l'équipe) § Cockpit
module Ports
  module Analytics
    # `weeks` : [Entities::Analytics::SchoolWeek] ; les clés des résultats sont les lundis (Date). Les enseignants actifs et les élèves apprenants
    # se lisent par Ports::Analytics::WeeklyActivesReadPort.
    module CockpitReadPort
      # Inscrits de chaque semaine et part activée (1er exercice sous 7 jours). → { Date => { signups: Integer, activated: Integer } }
      def activation(weeks:)
        raise NotImplementedError, "#{self.class} doit implémenter #activation"
      end

      # Rétention S+1 : élèves inscrits la semaine précédente (la cohorte) et ceux actifs dans la semaine. → { Date => { cohort: Integer, retained: Integer } }
      def retention(weeks:)
        raise NotImplementedError, "#{self.class} doit implémenter #retention"
      end

      # Classes avec au moins Entities::Analytics::CockpitRules::ACTIVE_CLASS_MIN_LEARNERS élèves apprenants. → { Date => Integer }
      def active_classes(weeks:)
        raise NotImplementedError, "#{self.class} doit implémenter #active_classes"
      end

      # Inscrits de la semaine par source (du plus fréquent, source nil dite « direct ») et cartes activées. → { sources: [{ source:, count: }], cards_activated: Integer }
      def inflow(week:)
        raise NotImplementedError, "#{self.class} doit implémenter #inflow"
      end
    end
  end
end

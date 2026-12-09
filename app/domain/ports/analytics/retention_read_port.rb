# 🧠 DOMAINE · Ports::Analytics::RetentionReadPort
# Rôle : contrat de lecture de la rétention par cohorte hebdomadaire d'inscription (onglet Rétention du Cockpit), propre au Lot B
# ADR  : XXXX (événements d'usage v2) §4.3.5 · UDR : XXXX (cockpit de l'équipe)
module Ports
  module Analytics
    module RetentionReadPort
      POPULATIONS = %i[students teachers].freeze
      SPLITS = %i[all level source school].freeze
      COHORTS = 8 # cohortes d'inscription lues
      STEPS = 6   # semaines suivantes lues (S+1 à S+6)

      # Les 8 dernières cohortes d'inscription jusqu'à la semaine `as_of` (Entities::Analytics::SchoolWeek) ; actif = une ligne de
      # l'agrégat hebdomadaire. `population` : :students ou :teachers ; `split` : :all, :level, :source ou :school.
      # → { segment (String | nil : nil pour :all ou « non renseigné ») => [Entities::Analytics::CohortRetention] }, cohortes les plus
      # anciennes d'abord, une cohorte vide absente ; Hash vide sans inscrit.
      def cohorts(population:, as_of:, split: :all)
        raise NotImplementedError, "#{self.class} doit implémenter #cohorts"
      end
    end
  end
end

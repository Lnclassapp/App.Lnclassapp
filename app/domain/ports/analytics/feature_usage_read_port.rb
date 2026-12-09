# 🧠 DOMAINE · Ports::Analytics::FeatureUsageReadPort
# Rôle : contrat de lecture de l'onglet « Fonctionnalités » du Cockpit (adoption, rétention S+4, intérêt des portes) ; port gelé, vague 2 Lot 0
# ADR  : XXXX (événements d'usage v2) §4.2 · UDR : XXXX (cockpit de l'équipe) § Fonctionnalités
module Ports
  module Analytics
    # Une mesure sans donnée vaut nil, jamais 0 (sauf `interest` : une porte sans clic vaut 0). Jours d'Abidjan ; les noms d'événements
    # qui comptent pour chaque fonctionnalité sont dans Entities::Analytics::FeatureCatalog. Lecture seule, sans lire le journal brut
    # quand un agrégat existe (analytics_weekly_actives pour les actifs).
    module FeatureUsageReadPort
      SEGMENTS = %i[students teachers].freeze

      # `segment` : :students ou :teachers ; `from`, `to` : Date, bornes incluses.
      # → { feature => { users: Integer, base: Integer, active_days: Float | nil } } pour chaque Entities::Analytics::Feature::ALL
      #   users : comptes du segment ayant fait au moins un usage de la fonctionnalité sur la période ;
      #   base : comptes actifs du segment sur la période (dénominateur de l'adoption, le même pour toutes les fonctionnalités) ;
      #   active_days : jours d'usage par utilisateur, ramenés à 30 jours (nil sans utilisateur).
      def adoption(segment:, from:, to:)
        raise NotImplementedError, "#{self.class} doit implémenter #adoption"
      end

      # `week` : Entities::Analytics::SchoolWeek (celle choisie). Rétention S+4 : part des utilisateurs de la fonctionnalité de la
      # semaine S-4 qui l'utilisent encore la semaine S.
      # → { feature => Float (0 à 100, une décimale) | nil } ; nil si la cohorte S-4 n'a pas 4 semaines ou n'a aucun utilisateur.
      def retention_s4(segment:, week:)
        raise NotImplementedError, "#{self.class} doit implémenter #retention_s4"
      end

      # Clics sur les portes « Bientôt disponible », tous rôles, élèves compris (`feature_interest`), comptés par compte.
      # → { door => Integer } pour chaque Entities::Analytics::Door::ALL ; une porte sans clic vaut 0.
      def interest(from:, to:)
        raise NotImplementedError, "#{self.class} doit implémenter #interest"
      end
    end
  end
end

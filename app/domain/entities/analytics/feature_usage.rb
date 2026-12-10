# 🧠 DOMAINE · Entities::Analytics::FeatureUsage
# Rôle : l'usage des fonctionnalités d'un segment sur 30 jours, prêt à afficher : une ligne par fonctionnalité (adoption, jours, rétention S+4, verdict) et l'intérêt des portes ; Ruby pur
# ADR  : XXXX (événements d'usage v2) §4.2 · UDR : XXXX (cockpit de l'équipe) § Fonctionnalités
module Entities
  module Analytics
    # segment : :students ou :teachers ; from, to : Date, la période lue (bornes incluses) ; rows : [Row] dans l'ordre de Feature::ALL ; doors : [DoorInterest] dans l'ordre de Door::ALL.
    class FeatureUsage < Data.define(:segment, :from, :to, :rows, :doors)
      # Comptes actifs du segment sur la période : le même dénominateur pour toutes les lignes.
      def base = rows.first.base

      # feature : symbole de Feature::ALL ; users, base : comptes ; adoption, retention : pourcentages (une décimale) ou nil sans mesure ;
      # active_days : jours d'usage par mois et par utilisateur ou nil ; verdict : symbole de FeatureVerdict::ALL ou nil.
      Row = Data.define(:feature, :users, :base, :adoption, :active_days, :retention, :verdict)

      # door : clé de Door::ALL ; count : comptes ayant cliqué (0 sans clic, jamais nil).
      DoorInterest = Data.define(:door, :count)
    end
  end
end

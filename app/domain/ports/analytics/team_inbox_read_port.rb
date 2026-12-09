# 🧠 DOMAINE · Ports::Analytics::TeamInboxReadPort
# Rôle : contrat de lecture de l'accueil de l'équipe (« À traiter », inscrits du jour, apprenants, établissements à risque) ; port gelé, vague 2 Lot 0
# ADR  : XXXX (événements d'usage v2) · UDR : XXXX (cockpit de l'équipe) ; maquette equipe-accueil.html
module Ports
  module Analytics
    module TeamInboxReadPort
      # Ce que l'équipe doit traiter, du plus ancien au plus récent : signalements des Révisions non traités, enseignants sans code en
      # attente de validation, demandes de suppression de compte ouvertes. `limit` lignes au plus.
      # → Array<Entities::Analytics::InboxItem>
      def pending_items(limit:)
        raise NotImplementedError, "#{self.class} doit implémenter #pending_items"
      end

      # Inscriptions du jour `date` (Date, Abidjan), tous rôles. → Integer
      def signups_on(date:)
        raise NotImplementedError, "#{self.class} doit implémenter #signups_on"
      end

      # Élèves apprenants distincts (au moins un exercice terminé) entre `from` et `to` (Date, bornes incluses). → Integer | nil (nil sans donnée)
      def learners_between(from:, to:)
        raise NotImplementedError, "#{self.class} doit implémenter #learners_between"
      end

      # Établissements à risque (Entities::Analytics::SchoolTrend) de la semaine `week` (Entities::Analytics::SchoolWeek). → Integer
      def at_risk_schools_count(week:)
        raise NotImplementedError, "#{self.class} doit implémenter #at_risk_schools_count"
      end
    end
  end
end

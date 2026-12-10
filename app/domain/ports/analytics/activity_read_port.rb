# 🧠 DOMAINE · Ports::Analytics::ActivityReadPort
# Rôle : contrat de lecture de l'onglet « Activité » (aujourd'hui, actifs sur la période, rétention à J+n), gelé pour les lots A, B et C
# ADR  : XXXX (agrégat d'activité quotidienne) §4.4 · UDR : XXXX (cockpit, onglet Activité)
module Ports
  module Analytics
    # `roles` : sous-ensemble de Entities::Analytics::ActivityRules::ROLES ; `school_id` : Integer, ou nil pour tous les établissements (ligne `all_schools`).
    module ActivityReadPort
      DayCounts = Data.define(:students, :teachers, :school_admins, :signups, :exercises)
      DayActives = Data.define(:day, :dau, :wau, :mau)
      CohortReturns = Data.define(:size, :returns) # returns : { 1..30 => Integer }
      SchoolOption = Data.define(:public_id, :name)

      # Journal du jour. → DayCounts
      def today_counts(day:, school_id:)
        raise NotImplementedError, "#{self.class} doit implémenter #today_counts"
      end

      # Cumul à la fin de l'heure `hour` d'un jour agrégé. → DayCounts, nil si le jour n'est pas agrégé
      def counts_at_hour(day:, hour:, school_id:)
        raise NotImplementedError, "#{self.class} doit implémenter #counts_at_hour"
      end

      # Jours agrégés seulement, du plus ancien au plus récent. → [DayActives]
      def daily_actives(from:, to:, roles:, school_id:)
        raise NotImplementedError, "#{self.class} doit implémenter #daily_actives"
      end

      # Premier jour agrégé. → Date, nil si aucun
      def first_rolled_day
        raise NotImplementedError, "#{self.class} doit implémenter #first_rolled_day"
      end

      # Dernier jour agrégé. → Date, nil si aucun
      def rolled_through
        raise NotImplementedError, "#{self.class} doit implémenter #rolled_through"
      end

      # Établissements ayant eu un actif depuis `since`, triés par nom. → [SchoolOption]
      def active_schools(since:)
        raise NotImplementedError, "#{self.class} doit implémenter #active_schools"
      end

      # → Integer, nil si l'identifiant public est inconnu
      def school_id_for(public_id:)
        raise NotImplementedError, "#{self.class} doit implémenter #school_id_for"
      end

      # `population` : :students ou :teachers ; cohorte des inscrits du `from` au `to`. → CohortReturns
      def cohort_returns(population:, from:, to:, school_id:)
        raise NotImplementedError, "#{self.class} doit implémenter #cohort_returns"
      end
    end
  end
end

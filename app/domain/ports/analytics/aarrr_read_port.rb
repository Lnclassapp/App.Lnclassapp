# 🧠 DOMAINE · Ports::Analytics::AarrrReadPort
# Rôle : contrat de lecture de l'écran AARRR de l'équipe (tuiles, entonnoir, cohortes, établissements) ; équipe seule
# ADR  : XXXX (journal d'événements), XXXX (attribution au premier contact) · UDR : XXXX (tableau de bord AARRR)
module Ports
  module Analytics
    # Filtres communs, tous nommés :
    #   from:, to:      Date, bornes incluses, jours d'Abidjan
    #   population:     :students (défaut) ou :teachers
    #   school_id:      Integer ou nil (tous les établissements)
    #   classroom_id:   Integer ou nil (toutes les classes ; sans effet si school_id est nil)
    # Une mesure sans donnée sur la période vaut nil, jamais 0 (« Pas encore de données », « mesuré depuis le … »).
    # Les jours clos se lisent dans analytics_daily_counts, le jour en cours dans analytics_events.
    module AarrrReadPort
      # Cinq tuiles Acquisition, Activation, Rétention, Parrainage, Revenu, plus l'heure du dernier rollup.
      # → { tiles: { acquisition:, activation:, retention:, referral:, revenue: }, rolled_up_at: Time | nil }
      #   chaque tuile : { value: Numeric | nil, previous: Numeric | nil, since: Date | nil }
      #   (previous : même durée juste avant `from` ; since : première date mesurée si la mesure démarre dans la période)
      def tiles(from:, to:, population: :students, school_id: nil, classroom_id: nil)
        raise NotImplementedError, "#{self.class} doit implémenter #tiles"
      end

      # Entonnoir des élèves, six marches ordonnées :
      #   visits, signups, first_lesson_read, first_exercise_completed, active_week_2, card_activated
      # « active_week_2 » = élève inscrit actif (active_day) au moins un jour entre J8 et J14 après son inscription.
      # → Array<{ step: Symbol, count: Integer | nil, since: Date | nil }> dans cet ordre (nil : non mesuré)
      def funnel(from:, to:, school_id: nil, classroom_id: nil)
        raise NotImplementedError, "#{self.class} doit implémenter #funnel"
      end

      # Ventilation d'une marche de l'entonnoir par classe (touche une marche).
      # step ∈ les six marches ci-dessus. → Array<{ classroom_id:, classroom_label:, count: Integer, share: Float }>
      def funnel_by_class(step:, from:, to:, school_id: nil, classroom_id: nil)
        raise NotImplementedError, "#{self.class} doit implémenter #funnel_by_class"
      end

      # Rétention par cohorte d'inscription (signup_completed), mesurée en active_day.
      # grain ∈ :day (J1→J30), :week (S1→S12), :nth (un seul pas, `step:` de 1 à 90 jours).
      # → Array<{ cohort: Date, size: Integer, cells: Array<{ step: Integer, active: Integer, rate: Float } | nil> }>
      #   cells[i] est nil quand la cohorte n'a pas encore atteint le pas (cellule vide, jamais 0 %).
      def cohorts(grain:, from:, to:, step: nil, population: :students, school_id: nil, classroom_id: nil)
        raise NotImplementedError, "#{self.class} doit implémenter #cohorts"
      end

      # Tableau par établissement, trié par `sort` (:active_7d par défaut, décroissant), 25 lignes par page.
      # → { rows: Array<{ school_id:, name:, signups:, activated:, active_7d:, k: Float | nil, revenue_xof: Integer }>, total: Integer }
      def schools(from:, to:, sort: :active_7d, page: 1, population: :students)
        raise NotImplementedError, "#{self.class} doit implémenter #schools"
      end
    end
  end
end

# 🧠 DOMAINE · Ports::Analytics::AarrrReadPort
# Rôle : contrat de lecture de l'entonnoir des élèves (onglet « Entonnoirs » du Cockpit) ; équipe seule
# ADR  : XXXX (journal d'événements), XXXX (attribution au premier contact) · UDR : XXXX (cockpit de l'équipe) § Entonnoirs
module Ports
  module Analytics
    # Les tuiles, la ventilation par classe, les cohortes et le tableau par établissement de l'ancien écran AARRR ont disparu (vague 2, Lot 0).
    # Filtres, tous nommés :
    #   from:, to:      Date, bornes incluses, jours d'Abidjan
    #   school_id:      Integer ou nil (tous les établissements)
    #   classroom_id:   Integer ou nil (toutes les classes ; sans effet si school_id est nil)
    # Une mesure sans donnée sur la période vaut nil, jamais 0 (« Pas encore de données », « mesuré depuis le … »).
    module AarrrReadPort
      # Entonnoir des élèves, six marches ordonnées :
      #   visits, signups, first_lesson_read, first_exercise_completed, active_week_2, card_activated
      # « active_week_2 » = élève inscrit actif (active_day) au moins un jour entre J8 et J14 après son inscription.
      # → Array<{ step: Symbol, count: Integer | nil, since: Date | nil }> dans cet ordre (nil : non mesuré)
      def funnel(from:, to:, school_id: nil, classroom_id: nil)
        raise NotImplementedError, "#{self.class} doit implémenter #funnel"
      end
    end
  end
end

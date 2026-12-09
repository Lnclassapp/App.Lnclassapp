# 🧠 DOMAINE · Ports::Analytics::TeacherFunnelReadPort
# Rôle : contrat de lecture de l'entonnoir enseignant du Cockpit (inscription → classe active) ; équipe seule
# ADR  : XXXX (événements d'usage v2) §4.3.5 · UDR : XXXX (cockpit de l'équipe)
module Ports
  module Analytics
    module TeacherFunnelReadPort
      STEPS = %i[signed_up school_joined classes_chosen link_shared students_joined first_assignment active_class].freeze

      # Enseignants inscrits sur les 4 semaines closes qui finissent à `week` (Entities::Analytics::SchoolWeek), suivis 14 jours chacun.
      # Un enseignant n'est compté à une étape que s'il a franchi la précédente.
      # → { steps: Array<{ step:, count:, share: Float | nil, conversion: Float | nil, median_days: Integer | nil }> dans l'ordre de STEPS,
      #     drops: Array<{ from:, to:, lost:, rate: }> (les deux plus fortes chutes, la plus forte d'abord),
      #     channels: Array<{ channel:, signups:, active_rate: Float | nil }> (de `signup_completed.flow`, le plus nombreux d'abord) }
      #   share : % de la première marche ; conversion : % de la marche précédente (0 à 100, une décimale) ; nil sans enseignant.
      def funnel(week:)
        raise NotImplementedError, "#{self.class} doit implémenter #funnel"
      end
    end
  end
end

# 🧠 DOMAINE · Entities::Assessment::ClassRemediation
# Rôle : la remédiation à faire en classe : les questions du devoir à reprendre (les moins réussies) et l'exercice de la même fiche qui les vise
# ADR  : 0101 (§4.2) · UDR : ux-compte-enseignant (suivi d'un devoir) · règle pure : ni base ni IA, l'exercice est déjà écrit et publié
module Entities
  module Assessment
    module ClassRemediation
      TARGET_LIMIT = 2

      # rates : le taux de réussite de chaque question du devoir, dans l'ordre, nil sans tentative.
      # → les numéros (à partir de 1) des questions les moins réussies, la plus faible d'abord, la première à égalité ;
      # une question sans tentative ou réussie par tous n'est pas une cible. Vide : rien à reprendre.
      def self.targets(rates:)
        rates.each_with_index.filter_map { |rate, index| [ rate, index + 1 ] if rate && rate < 100 }
             .min_by(TARGET_LIMIT) { |rate, number| [ rate, number ] }.map(&:last)
      end

      # exercises : les exercices publiés de la fiche du devoir (id, exercise_type), rangés par (position, id).
      # → l'exercice retenu par RemediationPick, jamais l'exercice du devoir lui-même (la classe vient de le rendre) ; nil sinon.
      def self.pick(exercises:, assigned_exercise_id:)
        chosen = RemediationPick.call(exercises:, source_exercise_id: assigned_exercise_id)
        chosen unless chosen&.id == assigned_exercise_id
      end
    end
  end
end

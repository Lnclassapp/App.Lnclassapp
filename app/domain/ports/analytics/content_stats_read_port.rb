# 🧠 DOMAINE · Ports::Analytics::ContentStatsReadPort
# Rôle : contrat de lecture de l'onglet « Contenus » du Cockpit (exercices à corriger, indicateurs, couverture du programme) ; port gelé, vague 2 Lot 0
# ADR  : XXXX (événements d'usage v2) · UDR : XXXX (cockpit de l'équipe) § Contenus
module Ports
  module Analytics
    # `from`, `to` : Date, bornes incluses, jours d'Abidjan. Lit question_attempts, exercise_sessions et le catalogue publié (requête
    # indexée ou agrégat, jamais un balayage de table). Les seuils (20 séances, 30 %) sont des constantes du domaine, posées par le Lot G.
    module ContentStatsReadPort
      # Exercices faits au moins 20 fois sur la période, dont moins de 30 % de bonnes réponses ou plus de 30 % d'abandon, triés par
      # séances perdues (séances abandonnées ou sous 30 %), décroissant ; `limit` lignes au plus.
      # → { rows: Array<{ exercise_id: String (public_id), title:, sessions: Integer, correct_rate: Float | nil, abandonment_rate: Float | nil,
      #                   lost_sessions: Integer }>, total: Integer }   (total : toutes les lignes qui passent le seuil, avant `limit`)
      def weak_exercises(from:, to:, limit:)
        raise NotImplementedError, "#{self.class} doit implémenter #weak_exercises"
      end

      # → { exercises_done_enough: Integer (exercices faits au moins 20 fois), abandonment_rate: Float | nil (abandon moyen, 0 à 100),
      #     lessons_without_practice: Integer (leçons publiées sans aucun exercice fait sur la période) }
      def totals(from:, to:)
        raise NotImplementedError, "#{self.class} doit implémenter #totals"
      end

      # Couverture du programme : leçons publiées d'un niveau et d'une matière, dont au moins un exercice a été fait sur la période.
      # → Array<{ level: String (slug), material: String (slug), done: Integer, published: Integer }> ; une matière absente d'un niveau n'a pas de ligne.
      def coverage(from:, to:)
        raise NotImplementedError, "#{self.class} doit implémenter #coverage"
      end
    end
  end
end

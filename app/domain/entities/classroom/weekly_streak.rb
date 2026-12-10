# 🧠 DOMAINE · Entities::Classroom::WeeklyStreak
# Rôle : la série de la semaine de l'élève, personnelle : les jours (lundi à dimanche, jour d'Abidjan) où il a terminé au moins un exercice, sur un objectif de 5 ; Ruby pur
# UDR  : accueil-eleve-ton-prochain-exercice (§3.3) · ADR : 0154 (aucun événement : tout se lit dans les copies terminées)
module Entities
  module Classroom
    class WeeklyStreak < Data.define(:days)
      GOAL = 5

      # days_worked : les dates (d'Abidjan) où une copie a été terminée, de n'importe quelle semaine ; today : un Date d'Abidjan.
      def self.from_days(days_worked, today:)
        monday = today.beginning_of_week(:monday)
        new(days: days_worked.uniq.count { it.between?(monday, monday + 6) })
      end

      # Zéro jour (le lundi, ou une semaine sans exercice) : le bloc entier est absent, jamais de segments vides.
      def visible? = days.positive?

      # Les segments pleins, au plus cinq : au-delà de l'objectif ils restent pleins, et le texte dit le vrai nombre.
      def filled = [ days, GOAL ].min
    end
  end
end

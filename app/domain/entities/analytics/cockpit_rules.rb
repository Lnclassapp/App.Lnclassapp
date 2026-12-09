# 🧠 DOMAINE · Entities::Analytics::CockpitRules
# Rôle : règles figées du Cockpit : qui est « actif » une semaine, classe active, croissance visée, ligne de base
# ADR  : XXXX (événements d'usage v2) §4.3.5 (amendement du 2026-12-09) · UDR : XXXX (cockpit de l'équipe)
module Entities
  module Analytics
    module CockpitRules
      # Enseignant actif : un devoir donné, un suivi consulté ou une relance envoyée dans la semaine.
      TEACHER_ACTIVITY = %w[active_day followup_viewed reminder_sent].freeze
      # Élève apprenant : au moins un exercice terminé dans la semaine.
      LEARNER_EVENT = "exercise_completed".freeze
      # Classe active : au moins 5 élèves apprenants dans la semaine.
      ACTIVE_CLASS_MIN_LEARNERS = 5
      # Objectif : +5 % par semaine des élèves apprenants.
      WEEKLY_GROWTH_GOAL = 0.05
      # Semaines mesurées hors vacances avant d'afficher un objectif.
      BASELINE_WEEKS = 4
      # Premier jour où le suivi et la relance sont journalisés : l'écran dit « mesuré depuis le 9 déc. 2026 ».
      TEACHER_ACTIVITY_SINCE = Date.new(2026, 12, 9)

      module_function

      def teacher_activity?(name) = TEACHER_ACTIVITY.include?(name)
    end
  end
end

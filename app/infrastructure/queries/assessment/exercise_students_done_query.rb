# 🔌 INFRA · Queries::Assessment::ExerciseStudentsDoneQuery
# Rôle : pour chaque exercice d'une feuille, le nombre d'élèves distincts ayant au moins une copie terminée et traitée, tous établissements ; un nombre, ni nom ni classe
# ADR  : 0097 (§4.5 : rien d'identifiant) · UDR : ux-assignation-enseignant (carte de l'équipe) · lecture réservée à l'équipe, décidée par l'appelant
module Queries
  module Assessment
    class ExerciseStudentsDoneQuery
      # { exercise public_id => Integer } ; un exercice que personne n'a fait est absent. Une seule requête groupée.
      def call(exercise_public_ids:)
        return {} if exercise_public_ids.empty?

        Orm::ExerciseSession.joins(:exercise)
                            .where(status: "completed", exercises: { public_id: exercise_public_ids })
                            .where(Queries::Assessment::Medals::TREATED_SQL)
                            .group("exercises.public_id").distinct.count(:student_id)
      end
    end
  end
end

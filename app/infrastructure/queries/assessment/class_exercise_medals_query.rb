# 🔌 INFRA · Queries::Assessment::ClassExerciseMedalsQuery
# Rôle : les médailles de la classe sur chaque exercice assigné d'une feuille : combien d'élèves présents en ont chaque palier
# ADR  : 0097 (§4.5 : rien d'une autre classe), médailles lues à la clôture · UDR : ux-assignation-enseignant (carte de l'exercice)
module Queries
  module Assessment
    class ClassExerciseMedalsQuery
      # Le Diamant (sans-faute) se compte avec l'Or : la carte n'affiche que trois paliers (décision du lot C, journal du chantier).
      TIER = { diamond: :gold, gold: :gold, silver: :silver, bronze: :bronze }.freeze
      RANK = { bronze: 0, silver: 1, gold: 2 }.freeze

      # exercise_ids = les public_id des exercices de la feuille. Seules les assignations actives de la classe comptent ; les élèves
      # sont les présents (ni partis, ni anonymisés, comme le suivi du devoir). Peu de requêtes, quel que soit le nombre d'exercices.
      # → { exercise public_id => { gold: 2, silver: 1, bronze: 0 } } ; un exercice sans assignation active est absent.
      def call(classroom_public_id:, exercise_ids:)
        return {} if exercise_ids.empty?

        classroom_id = Orm::Classroom.where(public_id: classroom_public_id).pick(:id)
        return {} if classroom_id.nil?

        rows = Orm::ClassroomAssignment.joins("INNER JOIN exercises ON exercises.id = classroom_assignments.assignable_id")
                                       .where(classroom_id:, status: "active", assignable_type: "Exercise", exercises: { public_id: exercise_ids })
                                       .pluck("classroom_assignments.id", "exercises.public_id")
        return {} if rows.empty?

        present = Queries::Classroom::AssignmentFollowUpQuery.present_students(classroom_id).pluck(:student_id)
        levels = Queries::Assessment::Medals.by_assignment(assignment_ids: rows.map(&:first), student_ids: present)
        rows.group_by(&:last).transform_values { |pairs| tally(pairs.map(&:first), levels) }
      end

      private

      # Un élève compte une fois par exercice, sur sa meilleure médaille (deux assignations actives de la même classe, au cas où).
      def tally(assignment_ids, levels)
        best = assignment_ids.each_with_object({}) do |assignment_id, merged|
          merged.merge!(levels.fetch(assignment_id, {}).transform_values { TIER.fetch(it) }) { |_, left, right| [ left, right ].max_by { RANK.fetch(it) } }
        end
        counts = best.values.tally
        { gold: counts.fetch(:gold, 0), silver: counts.fetch(:silver, 0), bronze: counts.fetch(:bronze, 0) }
      end
    end
  end
end

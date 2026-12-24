# 🔌 INFRA · Queries::Assessment::StudentSheetResultsQuery
# Rôle : ce que l'élève connecté a fait des exercices d'une feuille : sa meilleure copie traitée (médaille, note sur 20) et l'échéance des devoirs de sa classe pas encore rendus
# ADR  : 0097 (§4.5 : rien d'un autre élève), médailles lues à la clôture · UDR : ux-assignation-enseignant (carte de l'élève)
module Queries
  module Assessment
    class StudentSheetResultsQuery
      # tier : :gold | :silver | :bronze (le Diamant se compte avec l'Or, comme sur la carte de l'enseignant), nil sans médaille gagnée (« À refaire ») ; session_public_id : la page de résultat de cette copie.
      Done = Data.define(:session_public_id, :tier, :grade_on_20)
      # done : { exercise public_id => Done } (absent : pas encore fait) ; due : { exercise public_id => Date | nil } pour les devoirs à rendre.
      Result = Data.define(:done, :due)
      EMPTY = Result.new(done: {}, due: {})

      # Deux ou trois lectures, quel que soit le nombre d'exercices ; seul l'élève donné est lu. Une copie vide (aucune réponse) n'est pas faite.
      # due_public_ids : les exercices que la feuille dit à rendre (PrepareSheetsQuery, exercise.due).
      def call(student_id:, exercise_public_ids:, due_public_ids: [])
        return EMPTY if exercise_public_ids.empty?

        Result.new(done: done(student_id, exercise_public_ids), due: due(student_id, due_public_ids))
      end

      private

      # Une copie par exercice parmi les traitées : d'abord celles qui gagnent une médaille, puis la meilleure note, puis la plus récente.
      def done(student_id, exercise_public_ids)
        Orm::ExerciseSession.joins(:exercise)
                            .where(student_id:, status: "completed", exercises: { public_id: exercise_public_ids })
                            .where(Queries::Assessment::Medals::TREATED_SQL)
                            .order(Arel.sql("exercises.public_id"), Arel.sql("#{Medals::EARNED_SQL} DESC"), score_percent: :desc, completed_at: :desc, id: :desc)
                            .pluck(Arel.sql("DISTINCT ON (exercises.public_id) exercises.public_id"), :public_id, :score_percent, Arel.sql(Medals::EARNED_SQL))
                            .to_h { |exercise_id, session_id, score, earned| [ exercise_id, build(session_id, score, earned) ] }
      end

      def build(session_public_id, score_percent, earned)
        medal = Entities::Assessment::Grading.session_medal(score_percent, earned:)
        Done.new(session_public_id:, tier: (ClassExerciseMedalsQuery::TIER.fetch(medal) if medal),
                 grade_on_20: Entities::Assessment::Grading.grade_on_20(score_percent))
      end

      # Les assignations actives de sa classe principale, comme PendingAssignmentRepository (qui dit lesquelles sont à rendre).
      def due(student_id, due_public_ids)
        return {} if due_public_ids.empty?

        classrooms = Orm::ClassroomStudent.joins(:classroom).where(student_id:, primary: true, left_at: nil, classrooms: { status: "active" })
                                          .select(:classroom_id)
        Orm::ClassroomAssignment.joins("INNER JOIN exercises ON exercises.id = classroom_assignments.assignable_id")
                                .where(classroom_id: classrooms, status: "active", assignable_type: "Exercise", exercises: { public_id: due_public_ids })
                                .group("exercises.public_id").minimum("classroom_assignments.due_on")
      end
    end
  end
end

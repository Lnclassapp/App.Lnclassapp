# 🔌 INFRA · Queries::Assessment::ClassRemediationQuery
# Rôle : la remédiation à faire en classe d'un devoir : l'exercice publié de la même fiche que le devoir qui vise ses questions les moins réussies, et la lacune de la fiche dans la classe
# ADR  : 0043, 0101 (§4.2, §4.4) · UDR : ux-compte-enseignant (suivi d'un devoir) · après FollowAssignmentPolicy ; lit des lacunes de la classe : show_roster est l'Access de ReadClassroomPolicy · ne lit AUCUNE correction : le contrôleur la lit après RevealAnswersPolicy
module Queries
  module Assessment
    class ClassRemediationQuery
      # exercise_public_id, exercise_title, question_count : l'exercice proposé (sans sa correction) ; targets : les numéros des questions
      # du devoir à reprendre ; gap_count / present : « 18 élèves sur 40 ont la lacune » ; pitfall : « Le piège à éviter » de la fiche, "" sans.
      Proposal = Data.define(:exercise_public_id, :exercise_title, :question_count, :targets, :essential_name, :gap_count, :present,
                             :pitfall)
      Candidate = Data.define(:id, :public_id, :title, :exercise_type)

      ASSIGNED_COLUMNS = %w[classroom_assignments.classroom_id exercises.id exercises.essential_id essentials.slug essentials.name
                            essentials.sheet courses.slug].freeze

      # rates : le taux de réussite de chaque question du devoir (QuestionRate#rate), dans l'ordre.
      # → Proposal | nil : assignation inconnue, devoir sans fiche, pas de droit de lire les lacunes, aucune lacune, aucune question à
      # reprendre ou aucun autre exercice publié sur la fiche (jamais de remédiation vide).
      def call(classroom_public_id:, assignment_public_id:, rates:, show_roster:)
        targets = Entities::Assessment::ClassRemediation.targets(rates:)
        return if !show_roster || targets.empty?

        classroom_id, exercise_id, essential_id, essential_slug, essential_name, sheet, course_slug = assigned(classroom_public_id, assignment_public_id)
        return if essential_id.nil?

        gaps = gap_count(classroom_public_id, course_slug, essential_slug)
        pick = Entities::Assessment::ClassRemediation.pick(exercises: candidates(essential_id), assigned_exercise_id: exercise_id)
        return if gaps.zero? || pick.nil?

        Proposal.new(exercise_public_id: pick.public_id, exercise_title: pick.title, question_count: Orm::Question.where(exercise_id: pick.id).count,
                     targets:, essential_name:, gap_count: gaps, present: Queries::Classroom::AssignmentFollowUpQuery.present_students(classroom_id).count,
                     pitfall: sheet.to_h["pitfall"].to_s.strip.sub(/\AL.erreur fréquente\s*:\s*/i, ""))
      end

      private

      def assigned(classroom_public_id, assignment_public_id)
        Orm::ClassroomAssignment.joins(:classroom).joins("JOIN exercises ON exercises.id = classroom_assignments.assignable_id")
                                .joins("JOIN essentials ON essentials.id = exercises.essential_id JOIN courses ON courses.id = essentials.course_id")
                                .where(public_id: assignment_public_id, status: "active", assignable_type: "Exercise",
                                       classrooms: { public_id: classroom_public_id })
                                .pick(*ASSIGNED_COLUMNS)
      end

      # Les lacunes en attente de la fiche chez les élèves présents (ClassroomGapsQuery : fiche et cours publiés).
      def gap_count(classroom_public_id, course_slug, essential_slug)
        ClassroomGapsQuery.new.summary(classroom_public_id:, course_slugs: [ course_slug ], show_roster: true)
                          .find { it.essential_slug == essential_slug }&.pending_count.to_i
      end

      # Les exercices publiés de la fiche, rangés par (position, id) comme RemediationPick l'attend.
      def candidates(essential_id)
        Orm::Exercise.where(essential_id:, status: "published").order(:position, :id).pluck(:id, :public_id, :title, :exercise_type)
                     .map { Candidate.new(*it) }
      end
    end
  end
end

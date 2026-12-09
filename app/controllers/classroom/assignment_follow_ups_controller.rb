# 🌐 DELIVERY · Classroom::AssignmentFollowUpsController
# Rôle : rapport d'un exercice assigné : compteurs, questions les moins réussies, remédiation à faire en classe, élèves (?filter= : pas encore faits, faits, une médaille)
# ADR  : 0026, 0072, 0079, 0088, 0101, ADR-XXXX-evenements-d-usage-v2 (followup_viewed) · UDR : 0062, 0072, enseignant §3.8, ux-compte-enseignant (suivi d'un devoir) · FollowAssignmentPolicy vérifie la classe puis la matière avant le rapport : élève, direction, enseignant non autorisé → 403 ; la correction de la remédiation passe en plus par RevealAnswersPolicy
module Classroom
  class AssignmentFollowUpsController < AuthenticatedController
    include RecordsUsage

    allow_roles :teacher, :team

    def show
      @classroom = Queries::Classroom::ClassroomHeaderQuery.new.call(public_id: params[:classroom_public_id])
      # vie-de-la-classe, Lot C (ADR-0088, Q8) : une classe archivée n'a plus de page, quel que soit le rôle ; elle se restaure.
      return render_not_found if @classroom.nil? || @classroom.status == "archived"

      policy = Policies::Classroom::FollowAssignmentPolicy.new
      render_result policy.classroom_access(actor: current_actor, classroom: @classroom),
                    success: ->(_) { load_follow_up(policy) }
    end

    private

    # Archivée, d'une autre classe ou inconnue : 404 (ADR-0072 §4.4).
    def load_follow_up(policy)
      query = Queries::Classroom::AssignmentFollowUpQuery.new
      assignment = { classroom_public_id: @classroom.public_id, public_id: params[:public_id] }
      material_id = nil
      if current_actor.teacher?
        assignment_id, material_id = query.access_fields(**assignment)
        return render_not_found if assignment_id.nil?

        teacher_material_ids = Queries::Classroom::ClassroomOverviewQuery.teacher_material_ids(current_actor.user_id, @classroom.school_id)
        access = policy.call(actor: current_actor, classroom: @classroom, assignment_material_id: material_id, teacher_material_ids:)
        return render_forbidden unless access.success?
      end

      @follow_up = query.call(**assignment, material_id:)
      return render_not_found if @follow_up.nil?

      # ADR-XXXX-evenements-d-usage-v2 : la consultation s'écrit après les deux autorisations et la lecture du devoir.
      record_followup_view(object: "assignment", object_id: @follow_up.public_id, classroom_id: @classroom.id, assignment_id: @follow_up.id)
      @filter = requested_filter
      @comprehension = Queries::Assessment::ComprehensionDetailQuery.new.call(classroom_public_id: @classroom.public_id,
                                                                              assignment_public_id: @follow_up.public_id,
                                                                              badge: MEDALS.find { |medal| medal.name == @filter })
      @filter ||= @comprehension.present > @comprehension.done ? "pending" : "done"
      load_remediation
    end

    # Liste blanche (jamais de to_sym sur une entrée libre) : un filtre inconnu est ignoré. nil : « Pas encore faits » s'il en reste, sinon « Faits ».
    MEDALS = Entities::Assessment::Grading::BADGE_ORDER
    FILTERS = (%w[pending done] + MEDALS.map(&:name)).freeze
    def requested_filter = FILTERS.find { it == params[:filter] }

    # La remédiation à faire en classe : l'exercice de la même fiche, ses lacunes lues sous ReadClassroomPolicy (ADR-0101 §4.4), sa
    # correction lue seulement si RevealAnswersPolicy l'accorde pour cet exercice (enseignant et équipe, jamais l'élève). Sans l'un des
    # deux droits, la section n'existe pas : jamais une remédiation sans sa correction.
    def load_remediation
      access = Policies::Classroom::ReadClassroomPolicy.new.call(actor: current_actor, classroom: @classroom)
      @remediation = Queries::Assessment::ClassRemediationQuery.new.call(
        classroom_public_id: @classroom.public_id, assignment_public_id: @follow_up.public_id,
        rates: @comprehension.class_questions.map(&:rate), show_roster: access.success? && access.value.show_roster
      )
      @remediation_questions = remediation_correction if @remediation
      @remediation = nil if @remediation_questions.blank?
    end

    def remediation_correction
      exercise = Repositories::Assessment::ExerciseRepository.new.find_by_public_id(public_id: @remediation.exercise_public_id)
      return if exercise.nil?
      return unless Policies::Assessment::RevealAnswersPolicy.new.call(actor: current_actor, exercise:).success?

      Queries::Assessment::ExerciseDetailQuery.new.call(public_id: exercise.public_id, reveal: true).questions
    end
  end
end

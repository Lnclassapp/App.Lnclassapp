# 🌐 DELIVERY · Réponses, corrigé et notes d'une séance terminée de la Salle de révision
# Rôle : lit les rendus après la clôture, publie le corrigé manuel, marque juste ou faux chaque réponse d'un sujet libre et enregistre l'appréciation d'un participant ; chaque appel passe par un use case et sa policy
# ADR  : 0153
module Classroom
  class StudyRoomResultsController < StudyRoomActivityController
    include StudyRoomLifecycle

    secret_response :show
    before_action :load_session

    def show
      result = use_case(UseCases::Classroom::ReadStudyRoomResults).call(session_id: @session.id, viewer:)
      case result.code
      when nil then @results = result.value
      when :unavailable, :expired then redirect_to session_path, status: :see_other
      else render_not_found
      end
    end

    def publish
      result = use_case(UseCases::Classroom::PublishStudyRoomAnswerKey).call(session_id: @session.id, viewer:, entries: params.permit(entries: {}).fetch(:entries, {}).to_h)
      finish(result, done: "classroom.study_room_results.published", invalid: "classroom.study_room_results.publish_invalid", conflict: "classroom.study_room_results.publish_conflict")
    end

    def grade
      participation = @session.participations.joins(:student).find_by(users: { public_id: params[:student_public_id] })
      return render_not_found unless participation

      input = params.permit(:comment, marks: {})
      result = use_case(UseCases::Classroom::GradeStudyRoomCopy).call(session_id: @session.id, viewer:, student_id: participation.student_id, marks: marks_param(input), comment: input[:comment])
      finish(result, done: "classroom.study_room_results.graded", invalid: "classroom.study_room_results.grade_invalid")
    end

    private

    # Un tableau de marques ; une clé `marks` qui n'en est pas un (texte, liste) est transmise telle quelle et refusée par le use case.
    def marks_param(input)
      raw = params[:marks]
      raw.is_a?(ActionController::Parameters) ? input.to_h.fetch("marks") : (raw || {})
    end

    def load_session
      @session = @access.sessions.find_by(public_id: params[:public_id])
      return render_not_found unless @session

      settle_session(@session)
    end

    def viewer
      Entities::Classroom::StudyRoomViewer.new(user_id: @access.actor&.user_id, invitation_id: @access.guest&.id, student: @access.student? || false,
                                               grader: @access.announce? || @access.guest.present?)
    end

    def use_case(klass) = klass.new(policy: Policies::Classroom::StudyRoomResultsPolicy.method(:read), results: Repositories::Classroom::StudyRoomResultsRepository.new, clock: -> { Time.current })

    def finish(result, done:, invalid:, conflict: nil)
      case result.code
      when nil then redirect_to results_path, status: :see_other, notice: t(done)
      when :invalid then redirect_to results_path, status: :see_other, alert: t(invalid)
      when :conflict then redirect_to results_path, status: :see_other, alert: t(conflict)
      when :unavailable, :expired then redirect_to session_path, status: :see_other
      else render_not_found
      end
    end

    def session_path = study_room_session_path(@access.kind, @access.room, @session)
    def results_path = study_room_results_path(@access.kind, @access.room, @session)
    helper_method :session_path, :results_path
  end
end

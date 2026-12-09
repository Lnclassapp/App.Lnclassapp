# 🌐 DELIVERY · Composition d'une séance : sujet figé, sauvegarde de la copie, reprise
# ADR : 0153
module Classroom
  class StudyRoomCopiesController < StudyRoomActivityController
    include StudyRoomLifecycle

    secret_response :show, :update
    before_action :load_session

    def show
      return redirect_to session_path, status: :see_other unless composing?

      @copy = @session.copies.find_by(student_id: @access.actor.user_id)
      @remaining = window.remaining(Time.current)
    end

    def update
      frozen = freeze_subject(@session)
      result = frozen.failure? ? figement_refusal(frozen) : save(revision: Integer(params[:revision], exception: false), answers: answers_param)
      respond_to do |format|
        format.json { render json: payload(result), status: status_for(result) }
        format.html { redirect_after(result) }
      end
    end

    private

    def load_session
      return render_not_found unless @access.student?

      @session = @access.sessions.find_by(public_id: params[:public_id])
      return render_not_found unless @session

      settle_session(@session)
    end

    # Composer demande d'être inscrit et non retiré, dans la fenêtre ; sinon l'écran de la séance dit où elle en est.
    def composing?
      participation = @session.participations.find_by(student_id: @access.actor.user_id)
      return false unless participation && participation.removed_at.nil? && window.open?(Time.current) && @session.closed_at.nil?

      freeze_subject(@session)
      @subject = @session.reload.subject
      @subject.present?
    end

    # Tout échec du figement refuse l'écriture : avant le début c'est « trop tôt » (409), les autres codes gardent leur sens (403, 404).
    def figement_refusal(frozen) = frozen.code == :unavailable ? Shared::Result.failure(:expired) : Shared::Result.failure(frozen.code)

    def window =Entities::Classroom::StudyRoomWindow.new(starts_at: @session.starts_at, ends_at: @session.ends_at)

    def save(revision:, answers:)
      UseCases::Classroom::SaveStudyRoomCopy.new(policy: ->(state) { state.participant }, copies: Repositories::Classroom::StudyRoomCopyRepository.new, clock: -> { Time.current })
                                            .call(session_id: @session.id, student_id: @access.actor.user_id, revision:, answers:)
    end

    def answers_param = params.permit(answers: {}).fetch(:answers, {}).to_h.as_json

    def payload(result)
      return { status: result.code.to_s } if result.failure?

      { status: "saved", stored: result.value.stored, revision: result.value.revision, remaining: window.remaining(Time.current) }
    end

    def status_for(result)
      { nil => :ok, expired: :conflict, forbidden: :forbidden, invalid: :unprocessable_content, not_found: :not_found }.fetch(result.code)
    end

    def redirect_after(result)
      case result.code
      when nil then redirect_to copy_path, status: :see_other, notice: t("classroom.study_room_copies.saved")
      when :expired, :forbidden then redirect_to session_path, status: :see_other
      when :invalid then redirect_to copy_path, status: :see_other, alert: t("classroom.study_room_copies.invalid")
      else render_not_found
      end
    end

    def session_path = study_room_session_path(@access.kind, @access.room, @session)
    def copy_path = study_room_copy_path(@access.kind, @access.room, @session)
    helper_method :session_path, :copy_path
  end
end

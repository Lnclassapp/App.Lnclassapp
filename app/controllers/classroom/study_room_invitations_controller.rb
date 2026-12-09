# 🌐 DELIVERY · Classroom::StudyRoomInvitationsController
# Rôle : rejoindre une salle avec un compte élève ou un accès enseignant invité distinct
# ADR : 0153, XXXX-evenements-d-usage-v2 (study_room_joined) · UDR : 0197
module Classroom
  class StudyRoomInvitationsController < ApplicationController
    PENDING_COOKIE = :pending_study_room_invitation
    GUEST_COOKIE = :study_room_guest

    include ShellLayout
    include FirstExercisePrompt
    include RecordsBehavior

    allow_unauthenticated_access
    # UDR-0197, chantier ux-salle-de-revision : l'élève connecté rejoint une salle dans son shell ; le visiteur sans
    # compte et l'enseignant invité (écran guest) gardent le layout d'entrée.
    layout -> { in_shell? ? "shell" : "application" }
    helper_method :in_shell?
    secret_response :show, :create, :guest
    before_action :private_response
    rate_limit to: 20, within: 1.minute, only: %i[show create]

    def show
      @code = code.presence || (cookies.encrypted[PENDING_COOKIE].to_s if current_actor&.student?)
      @invitation = repository.invitation_for(code: @code, at: Time.current) if @code.present?
      return render :unavailable, status: :not_found if @code.present? && (!@invitation || @invitation.activated_at)

      render :preview
    end

    def create
      cookies.delete(PENDING_COOKIE) if current_actor&.student?
      invitation = repository.invitation_for(code:, at: Time.current)
      return render :unavailable, status: :not_found unless invitation
      return start_student_login if !invitation.teacher? && !authenticated?

      result = repository.redeem(code:, actor: current_actor, at: Time.current)
      return render :unavailable, status: :not_found if result.code == :not_found

      render_result result, success: ->(access) { record_join(access); enter_room(access) }
    end

    def guest
      @room = Orm::PrivateStudyRoom.find_by(public_id: params[:public_id])
      return render :unavailable, status: :not_found unless @room

      @invitation = @room.invitations.valid_at(Time.current).where(role: "teacher").where.not(activated_at: nil)
                         .find_by(public_id: cookies.encrypted[GUEST_COOKIE])
      return render :unavailable, status: :not_found unless @invitation

      render :guest
    end

    private

    def in_shell? = action_name != "guest" && current_actor.present? && !(current_actor.teacher? && current_actor.school_id.nil?)

    def code = params.permit(:code)[:code].to_s.strip.downcase
    def repository = Repositories::Classroom::PrivateStudyRoomRepository.new

    def private_response
      response.headers["Referrer-Policy"] = "no-referrer"
      response.headers["X-Robots-Tag"] = "noindex, nofollow"
    end

    def start_student_login
      cookies.encrypted[PENDING_COOKIE] = cookie_options.merge(value: code, expires: 15.minutes.from_now)
      redirect_to new_session_path, status: :see_other
    end

    # study_room_joined (ADR-XXXX-evenements-d-usage-v2 §4.2) : un élève qui entre dans la salle d'un autre, une fois par salle et par membre ;
    # le propriétaire qui rouvre son lien et l'enseignant invité n'écrivent rien.
    def record_join(access)
      room = access.private_study_room
      if current_actor&.student? && !access.teacher? && current_actor.user_id != room.owner_id
        behavior.study_room_joined(actor: current_actor, room_id: room.id, kind: "private", size: room.memberships.active.count + 1)
      end
    end

    def enter_room(access)
      room = access.private_study_room
      return redirect_to(private_study_room_path(room), status: :see_other) unless access.teacher?

      path = guest_study_room_path(room)
      cookies.encrypted[GUEST_COOKIE] = cookie_options.merge(value: access.public_id, path:, expires: access.expires_at)
      redirect_to path, status: :see_other
    end

    def cookie_options = { httponly: true, same_site: :lax, secure: !Rails.env.local? }
  end
end

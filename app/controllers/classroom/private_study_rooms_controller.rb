# 🌐 DELIVERY · Classroom::PrivateStudyRoomsController
# Rôle : créer, consulter et administrer une salle privée
# ADR : 0153, XXXX-evenements-d-usage-v2 (study_room_created) · UDR : 0197
module Classroom
  class PrivateStudyRoomsController < AuthenticatedController
    include StudyRoomWindow

    # Chantier ux-salle-de-revision, lot W : servi dans la fenêtre de la liste, l'écran n'a ni menu ni barre.
    layout -> { study_room_window? ? StudyRoomWindow::LAYOUT : (turbo_frame_request? && !document_reload? ? "turbo_rails/frame" : "shell") }
    allow_roles :student
    secret_response :show, :issue
    before_action :set_room, only: :show
    before_action :hide_private_responses

    def show
    end

    def create
      result = UseCases::Classroom::CreatePrivateStudyRoom.new(rooms: repository, policy: method(:can_create?), clock: Time.zone,
                                                               event_log: Repositories::Analytics::EventLogRepository.new)
                                                        .call(actor: current_actor, name: params.permit(:name)[:name].to_s.squish)
      return redirect_to study_room_path, alert: t(".invalid"), status: :see_other if result.code == :invalid

      render_result result, success: ->(room) { redirect_to private_study_room_path(room), status: :see_other }
    end

    def issue
      input = params.permit(:guest_name)
      policy = Policies::Classroom::PrivateStudyRoomPolicy.method(:manage?)
      result = UseCases::Classroom::IssuePrivateStudyRoomInvitation.new(rooms: repository, clock: Time.zone, policy:)
                          .call(actor: current_actor, room_id: params[:public_id], role: params[:role], guest_name: input[:guest_name].to_s.squish)
      return redirect_to private_study_room_path(params[:public_id]), alert: t(".invalid"), status: :see_other if result.code == :invalid

      render_result result, success: ->(issued) { @issued = issued; render :issued, status: :created }
    end

    def revoke
      result = repository.revoke_invitation(actor: current_actor, room_id: params[:public_id], invitation_id: params[:invitation_id], at: Time.current)
      render_result result, success: ->(_) { return_to_room }
    end

    def member
      result = repository.update_member(actor: current_actor, room_id: params[:public_id], student_public_id: params[:student_id],
                                        operation: params.permit(:operation)[:operation], at: Time.current)
      return head :unprocessable_content if result.code == :invalid

      render_result result, success: ->(_) { return_to_room }
    end

    private

    def can_create?(actor:) = actor.student? && Queries::Classroom::StudyRoomPilotQuery.new.call(actor:).exists?
    def repository = Repositories::Classroom::PrivateStudyRoomRepository.new

    def hide_private_responses
      no_store
      response.headers["X-Robots-Tag"] = "noindex, nofollow"
    end

    def set_room
      @access = Queries::Classroom::PrivateStudyRoomsQuery.new.access(actor: current_actor, public_id: params[:public_id])
      return render_not_found unless @access

      @room = @access.room
      @memberships = @room.memberships.active.includes(:student).order(:id)
      @invitations = @room.invitations.valid_at(Time.current).order(:id) if @access.can_manage
    end

    def return_to_room = redirect_to(private_study_room_path(params[:public_id]), status: :see_other)
  end
end

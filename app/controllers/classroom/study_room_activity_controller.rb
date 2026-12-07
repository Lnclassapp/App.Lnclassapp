# 🌐 DELIVERY · Autorisation commune pour les opérations des lots B et C
# ADR : 0153
module Classroom
  class StudyRoomActivityController < ApplicationController
    allow_unauthenticated_access
    before_action :open_study_room

    private

    def open_study_room
      no_store
      response.headers["X-Robots-Tag"] = "noindex, nofollow"
      return require_authentication if params[:kind] != "invite" && !authenticated?
      return require_verified_second_factor if params[:kind] != "invite" && current_actor.nil?

      @access = room_access
      render_not_found unless @access
    end

    def room_access
      access_query.call(kind: params[:kind], public_id: params[:room_public_id], actor: current_actor,
                                  guest_key: cookies.encrypted[StudyRoomInvitationsController::GUEST_COOKIE], at: Time.current)
    end

    def access_query = Queries::Classroom::StudyRoomAccessQuery.new

    def room_location
      case @access.kind
      when "classe" then classroom_study_room_path(@access.room)
      when "privees" then private_study_room_path(@access.room)
      when "invite" then guest_study_room_path(@access.room)
      end
    end
    helper_method :room_location
  end
end

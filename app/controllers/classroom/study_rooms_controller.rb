# 🌐 DELIVERY · Classroom::StudyRoomsController
# Rôle : ouvrir l’accueil de Salle de révision aux élèves et professeurs éligibles au pilote
# ADR : 0153 · UDR : 0197
module Classroom
  class StudyRoomsController < AuthenticatedController
    allow_roles :student, :teacher
    secret_response :show, :classroom

    before_action :private_response

    def show
      @private_rooms = Queries::Classroom::PrivateStudyRoomsQuery.new.call(actor: current_actor).order(:name).to_a
      @classrooms = Queries::Classroom::StudyRoomPilotQuery.new.call(actor: current_actor).order(:name).to_a
      return render_not_found if @classrooms.empty? && @private_rooms.empty?

      @previews = Queries::Classroom::StudyRoomPreviewsQuery.new.call(classrooms: @classrooms, private_rooms: @private_rooms)
    end

    def classroom
      @classroom = Queries::Classroom::StudyRoomPilotQuery.new.call(actor: current_actor).find_by(public_id: params[:public_id])
      return render_not_found unless @classroom

      room = Orm::StudyRoomSession.where(classroom_id: @classroom.id)
      @upcoming_sessions = room.where("ends_at > ?", Time.current).order(:starts_at).limit(50).to_a
      @posts = Orm::StudyRoomPost.where(classroom_id: @classroom.id).visible
      @announcement_count = @posts.where(kind: "announcement").count
      @message_count = @posts.where(kind: "message").count
    end

    private

    def private_response
      no_store
      response.headers["X-Robots-Tag"] = "noindex, nofollow"
    end
  end
end

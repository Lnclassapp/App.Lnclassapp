# 🌐 DELIVERY · Teams::StudyRoomPilotsController
# Rôle : lire et changer les classes et niveaux pilotes depuis le Référentiel de l’équipe
# ADR : 0153 · UDR : 0197
module Teams
  class StudyRoomPilotsController < BaseController
    before_action :authorize_pilot, only: :show

    def show
      @levels = Orm::Level.order(:position).to_a
      @schools = Orm::School.where(status: "active").order(:name).pluck(:name, :public_id)
      @school_key = pilot_params[:school].presence
      @classrooms = if @school_key
        Queries::Classroom::StudyRoomPilotQuery.current_classrooms.where(schools: { public_id: @school_key })
                                                    .includes(:level).order(:name).to_a
      else
        []
      end
    end

    def update
      inputs = pilot_params
      result = UseCases::Classroom::UpdateStudyRoomPilot.new(
        targets: Repositories::Classroom::StudyRoomPilotRepository.new, policy: Policies::Classroom::ManageStudyRoomPilotPolicy.new
      ).call(actor: current_actor, scope: inputs[:scope], key: inputs[:key],
             enabled: { "1" => true, "0" => false }[inputs[:enabled]])
      return head :unprocessable_content if result.code == :invalid

      render_result result, success: ->(_) { redirect_to teams_study_room_pilot_path(school: inputs[:school]), notice: t(".saved"), status: :see_other }
    end

    private

    def pilot_params = params.permit(:scope, :key, :enabled, :school)

    def authorize_pilot
      render_result Policies::Classroom::ManageStudyRoomPilotPolicy.new.call(actor: current_actor), success: ->(_) { }
    end
  end
end

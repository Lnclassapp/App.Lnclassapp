# 🌐 DELIVERY · Instruction des signalements de Salle de révision
# ADR : 0153
module Teams
  class StudyRoomReportsController < BaseController
    secret_response :index

    def index
      pending = Orm::StudyRoomReport.where(resolved_at: nil).select(:study_room_post_id)
      @posts = Queries::Classroom::StudyRoomPostDetailsQuery.new.call(
        Orm::StudyRoomPost.where(id: pending).order(id: :desc).limit(50), moderation: true
      )
    end

    def update
      post = Orm::StudyRoomPost.find_by(public_id: params[:post_public_id])
      return render_not_found unless post

      operation = params.permit(:operation)[:operation]
      return head :unprocessable_content unless %w[hide dismiss].include?(operation)

      post.with_lock do
        reports = Orm::StudyRoomReport.where(study_room_post: post, resolved_at: nil)
        return render_not_found unless reports.exists?

        now = Time.current
        post.update!(hidden_at: now, hidden_by_id: current_actor.user_id) if operation == "hide" && !post.hidden_at
        reports.update_all(resolved_at: now, resolved_by_id: current_actor.user_id, updated_at: now)
      end
      redirect_to teams_study_room_reports_path, status: :see_other
    end
  end
end

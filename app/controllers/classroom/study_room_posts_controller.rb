# 🌐 DELIVERY · Annonces, échanges et modération de la Récré
# ADR : 0153, XXXX-evenements-d-usage-v2 (study_room_reported)
module Classroom
  class StudyRoomPostsController < StudyRoomActivityController
    secret_response :index
    before_action :load_post, only: %i[hide report mute]

    def index
      query = Queries::Classroom::StudyRoomPostDetailsQuery.new
      visible = @access.posts.visible.order(id: :desc)
      @announcements = query.call(visible.where(kind: "announcement").limit(20))
      @messages = query.call(visible.where(kind: "message").limit(60)).reverse
      @closed = @access.sessions.running_at(Time.current).exists?
      @muted = muted_at?(Time.current)
      input = reply_input
      @reply_to = @access.posts.visible.find_by(public_id: input[:reply_to]) if input[:reply_to].present?
      @subject = @access.sessions.find_by(public_id: input[:subject]) if input[:subject].present? && !@reply_to
      @can_announce = @access.official? && @access.announce?
      @announcing = @can_announce && (@closed || params[:mode] == "announcement")
    end

    def create
      input = reply_input
      return head :unprocessable_content unless %w[message announcement].include?(input[:post_kind])

      body = input[:body].to_s.strip
      return return_to_recreation(:invalid) unless body.length.between?(1, 2_000)

      outcome = with_current_room do
        now = Time.current
        if input[:post_kind] == "announcement"
          post_announcement(input, body)
        else
          post_message(input, body, now)
        end
      end
      return render_not_found if outcome == :not_found
      return render_forbidden if outcome == :forbidden

      return_to_recreation(outcome)
    end

    def hide
      return render_forbidden unless @access.moderator

      result = with_current_room do
        next :forbidden unless @access.moderator

        @post.with_lock { @post.update!(hidden_at: Time.current, hidden_by_id: @access.actor.user_id) unless @post.hidden_at }
        :saved
      end
      finish_moderation(result)
    end

    def report
      return render_forbidden unless @access.actor

      result = with_current_room do
        outcome = UseCases::Classroom::ReportStudyRoomPost
                  .new(policy: ->(reporter_id) { reporter_id.present? }, reports: Repositories::Classroom::StudyRoomReportRepository.new,
                       event_log: Repositories::Analytics::EventLogRepository.new, clock: Time.zone)
                  .call(post_id: @post.id, reporter_id: @access.actor.user_id, actor: @access.actor,
                        kind: @access.official? ? "classroom" : "private", classroom_id: (@access.room.id if @access.official?))
        outcome.success? ? :reported : outcome.code
      end
      finish_moderation(result)
    end

    def mute
      return render_forbidden unless @access.announce? && @post.author.role == "student"

      result = with_current_room do
        next :forbidden unless @access.announce?

        suspension = Orm::StudyRoomMute.find_or_initialize_by(classroom: @access.room, student: @post.author)
        suspension.update!(teacher_id: @access.actor.user_id, expires_at: 1.hour.from_now)
        :muted
      end
      finish_moderation(result)
    end

    private

    def reply_input = params.permit(:post_kind, :body, :reply_to, :subject)

    def post_announcement(input, body)
      return :forbidden unless @access.announce?
      return :invalid if input[:reply_to].present? || input[:subject].present?

      @access.posts.create!(kind: "announcement", body:, author_id: @access.actor.user_id)
      :saved
    end

    def post_message(input, body, now)
      return :closed if @access.sessions.running_at(now).exists?
      return :suspended if muted_at?(now)
      return :invalid if input[:reply_to].present? && input[:subject].present?

      sender = @access.attribution(account: :author_id, invitation: :author_invitation_id)
      if @access.posts.where(sender).where(kind: "message").where("created_at > ?", now - 3.seconds).exists?
        return :slow
      end

      parent = @access.posts.visible.find_by(public_id: input[:reply_to]) if input[:reply_to].present?
      subject = @access.sessions.find_by(public_id: input[:subject]) if input[:subject].present?
      return :not_found if (input[:reply_to].present? && !parent) || (input[:subject].present? && !subject)

      @access.posts.create!(**sender, kind: "message", body:, reply_to: parent, study_room_session: subject)
      :saved
    end

    def load_post
      @post = @access.posts.visible.find_by(public_id: params[:public_id])
      render_not_found unless @post
    end

    def with_current_room
      @access.room.with_lock do
        @access = room_access
        @access ? yield : :not_found
      end
    end

    def muted_at?(now)
      @access.official? && @access.student? &&
        Orm::StudyRoomMute.where(classroom: @access.room, student_id: @access.actor.user_id).where("expires_at > ?", now).exists?
    end

    def finish_moderation(result)
      return render_not_found if result == :not_found
      return render_forbidden if result == :forbidden

      return_to_recreation(result)
    end

    def return_to_recreation(result)
      key = %i[saved reported muted].include?(result) ? :notice : :alert
      redirect_to study_room_recreation_path(@access.kind, @access.room),
                  status: :see_other, flash: { key => t("classroom.study_room_posts.feedback.#{result}") }
    end
  end
end

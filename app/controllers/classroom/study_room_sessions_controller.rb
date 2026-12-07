# 🌐 DELIVERY · Programmation et participation aux séances de révision
# ADR : 0153
module Classroom
  class StudyRoomSessionsController < StudyRoomActivityController
    include ReadsOwnLevel
    secret_response :index, :new, :show, :create
    before_action :load_session, only: %i[show join remove]

    def index
      now = Time.current
      @running = @access.sessions.running_at(now).order(:starts_at).to_a
      @upcoming = @access.sessions.where("starts_at > ?", now).order(:starts_at).limit(50).to_a
      @finished = @access.sessions.where("ends_at <= ?", now).order(ends_at: :desc).limit(50).to_a
      @participations = @access.student? ? Orm::StudyRoomParticipation.where(student_id: @access.actor.user_id, study_room_session_id: @upcoming.map(&:id)).index_by(&:study_room_session_id) : {}
    end

    def new
      @input = session_input
      render :new if load_source
    end

    def create
      @input = session_input
      return unless load_source

      @questions = custom_questions
      result = UseCases::Classroom::ScheduleStudyRoomSession.new(policy: ->(access) { access.present? },
                                                                 sessions: method(:save_session), clock: -> { Time.current }).call(
        access: @access, title: @input[:title].to_s.strip, instructions: @input[:instructions].to_s.strip, source: @source,
        starts_at: parse_time(@input[:starts_at]), ends_at: parse_time(@input[:ends_at]), questions: @questions
      )
      return render_not_found if result.code == :forbidden

      if result.success?
        redirect_to session_path(result.value), status: :see_other
      else
        flash.now[:alert] = t("classroom.study_room_sessions.invalid")
        render :new, status: :unprocessable_content
      end
    end

    def show
      @participation = @session.participations.find_by(student_id: @access.actor.user_id) if @access.student?
      @participants = @session.participations.where(removed_at: nil).includes(:student) if @access.announce?
    end

    def join
      return render_forbidden unless @access.student?

      @access.room.with_lock do
        return render_not_found unless room_access

        @session.with_lock do
          return head :conflict if Time.current >= @session.ends_at

          participation = @session.participations.find_or_initialize_by(student_id: @access.actor.user_id)
          return render_forbidden if participation.removed_at

          participation.save! if participation.new_record?
        end
      end
      redirect_to session_path(@session), status: :see_other
    end

    def remove
      return render_forbidden unless @access.announce?

      @session.with_lock do
        participation = @session.participations.joins(:student).find_by(users: { public_id: params[:student_public_id] })
        return render_not_found unless participation

        participation.update!(removed_at: Time.current, removed_by_id: @access.actor.user_id) unless participation.removed_at
      end
      redirect_to session_path(@session), status: :see_other
    end

    private

    def session_input
      params.permit(:title, :instructions, :starts_at, :ends_at, :course_slug, :sheet, :exercise_public_id)
    end

    def custom_questions
      fields = params.permit(questions: %i[type prompt details]).fetch(:questions, {})
      rows = fields.is_a?(ActionController::Parameters) ? fields.values : Array(fields)
      rows.first(UseCases::Classroom::ScheduleStudyRoomSession::MAX_QUESTIONS + 1).map do |row|
        %w[type prompt details].index_with { |key| row[key].to_s.strip }
      end
    end

    def parse_time(value)
      return unless value&.match?(/\A\d{4}-\d{2}-\d{2}T\d{2}:\d{2}\z/)

      Time.zone.strptime(value, "%Y-%m-%dT%H:%M").tap do |parsed|
        return unless parsed.strftime("%Y-%m-%dT%H:%M") == value
      end
    rescue ArgumentError
      nil
    end

    def load_source
      return true if @input[:course_slug].blank? && @input[:sheet].blank? && @input[:exercise_public_id].blank?
      unless @access.official?
        render_not_found
        return false
      end
      return false if refuse_out_of_level(course_slug: @input[:course_slug]) || refuse_out_of_material(course_slug: @input[:course_slug])

      @source = Queries::Classroom::StudyRoomLessonSourceQuery.new.call(classroom: @access.room,
                                                                       course_slug: @input[:course_slug], sheet_key: @input[:sheet],
                                                                       exercise_public_id: @input[:exercise_public_id], actor: current_actor)
      return true if @source

      render_not_found
      false
    end

    def save_session(access:, source:, questions:, **attributes)
      item = access.room.with_lock do
        return Shared::Result.failure(:forbidden) unless room_access
        return Shared::Result.failure(:invalid) if attributes[:starts_at] <= Time.current

        access.sessions.create!(**attributes, **access.attribution(account: :organizer_id, invitation: :organizer_invitation_id),
                                course: source&.course, sheet_key: source&.sheet&.dom_id,
                                exercise_public_ids: source&.exercise_public_ids || [], custom_questions: questions)
      end
      Shared::Result.success(item)
    end

    def load_session
      @session = @access.sessions.find_by(public_id: params[:public_id])
      render_not_found unless @session
    end

    def session_path(item) = study_room_session_path(@access.kind, @access.room, item)
  end
end

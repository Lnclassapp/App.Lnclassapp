# 🌐 DELIVERY · Programmation et participation aux séances de révision
# ADR : 0153
module Classroom
  class StudyRoomSessionsController < StudyRoomActivityController
    include ReadsOwnLevel
    include StudyRoomLifecycle
    secret_response :index, :new, :show, :create
    before_action :load_session, only: %i[show join remove]
    helper_method :lesson_classrooms

    def index
      now = Time.current
      @access.sessions.where(closed_at: nil).where("ends_at <= ?", now).find_each { settle_session(it) }
      @running = @access.sessions.running_at(now).order(:starts_at).to_a
      @upcoming = @access.sessions.where("starts_at > ?", now).order(:starts_at).limit(50).to_a
      @finished = @access.sessions.where(ends_at: Entities::Classroom::StudyRoomRetention.cutoff(now)..now).order(ends_at: :desc).limit(50).to_a
      @participations = @access.student? ? Orm::StudyRoomParticipation.where(student_id: @access.actor.user_id, study_room_session_id: @upcoming.map(&:id)).index_by(&:study_room_session_id) : {}
    end

    def new
      @input = session_input
      return unless load_source

      load_lesson_step if lesson_picking?
      render :new unless performed?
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
      settle_session(@session)
      @window = Entities::Classroom::StudyRoomWindow.new(starts_at: @session.starts_at, ends_at: @session.ends_at)
      @participation = @session.participations.find_by(student_id: @access.actor.user_id) if @access.student?
      load_own_copy if @participation
      now = Time.current
      @retention_over = Entities::Classroom::StudyRoomRetention.expired?(@session.ends_at, now)
      @results_open = @window.state(now) == :closed && !@retention_over && @session.subject.present? && (@participation.nil? || @participation.removed_at.nil?)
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

    # Le rendu de l'élève : sa copie, et le sujet figé pour la lire. Jamais la correction, jamais la copie d'un autre (lot E).
    def load_own_copy
      @copy = @session.copies.find_by(student_id: @access.actor.user_id)
      @subject = @session.subject if @window.state(Time.current) == :closed
      @storage_key = "lnclass:study-room:#{@session.public_id}:#{@access.actor.user_id}"
    end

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
      return true if lesson_picking? || (@input[:course_slug].blank? && @input[:sheet].blank? && @input[:exercise_public_id].blank?)
      return refuse_lesson if lesson_classrooms.empty?
      return false if refuse_out_of_level(course_slug: @input[:course_slug]) || refuse_out_of_material(course_slug: @input[:course_slug])

      query = Queries::Classroom::StudyRoomLessonSourceQuery.new
      @source = lesson_classrooms.lazy.filter_map do |classroom|
        query.call(classroom:, course_slug: @input[:course_slug], sheet_key: @input[:sheet],
                   exercise_public_id: @input[:exercise_public_id], actor: current_actor)
      end.first
      @source ? true : refuse_lesson
    end

    def refuse_lesson
      render_not_found
      false
    end

    # Chantier ux-salle-de-revision, lot X : les classes dont le niveau et la série bornent les leçons proposables. « Ma classe » : la
    # classe elle-même ; une salle privée : les classes pilotes de l'élève, qui en est membre (l'accès est déjà vérifié) ; l'invité : aucune.
    def lesson_classrooms
      @lesson_classrooms ||=
        if @access.official? then [ @access.room ]
        elsif @access.kind == "privees" && @access.student? then Queries::Classroom::StudyRoomPilotQuery.new.call(actor: current_actor).order(:name).to_a
        else []
        end
    end

    # « Depuis un cours » : le cours puis la fiche se choisissent avant le formulaire, qui reçoit alors course_slug et sheet.
    def lesson_picking?
      action_name == "new" && (params[:from] == "lesson" || (@input[:course_slug].present? && @input[:sheet].blank? && @input[:exercise_public_id].blank?))
    end

    def load_lesson_step
      return refuse_lesson if lesson_classrooms.empty?

      courses = lesson_courses
      return @lesson_courses = courses.order(:name).to_a if @input[:course_slug].blank?

      @lesson_course = courses.find_by(slug: @input[:course_slug])
      return refuse_lesson unless @lesson_course
      return if refuse_out_of_level(course_slug: @lesson_course.slug) || refuse_out_of_material(course_slug: @lesson_course.slug)

      @lesson_sheets = Queries::Catalog::PrepareSheetsQuery.new.call(course_slug: @lesson_course.slug, actor: current_actor).sheets.select { it.exercises.any? }
    end

    def lesson_courses
      scope = Orm::Course.where(status: "published", level_id: lesson_classrooms.map(&:level_id))
      series = lesson_classrooms.map(&:series_id)
      scope = scope.where(series_id: [ nil, *series.compact ])
      return scope unless current_actor.teacher?

      slugs = Queries::Catalog::TeacherAudienceQuery.new.call(teacher_id: current_actor.user_id, school_id: current_actor.school_id).materials.map(&:slug)
      scope.joins(:material).where(materials: { slug: slugs })
    end

    def save_session(access:, source:, questions:, **attributes)
      item = access.room.with_lock do
        return Shared::Result.failure(:forbidden) unless room_access
        return Shared::Result.failure(:invalid) if attributes[:starts_at] <= Time.current

        access.sessions.create!(**attributes, **access.attribution(account: :organizer_id, invitation: :organizer_invitation_id),
                                course: source&.course, sheet_key: source&.sheet&.dom_id,
                                exercise_public_ids: source&.exercise_public_ids || [], custom_questions: questions)
      end
      # ADR-0153 : la clôture se joue à l'échéance ; si le job tarde ou se perd, toute lecture ou écriture la rattrape.
      Classroom::CloseStudyRoomSessionJob.set(wait_until: item.ends_at).perform_later(item.id)
      Shared::Result.success(item)
    end

    def load_session
      @session = @access.sessions.find_by(public_id: params[:public_id])
      render_not_found unless @session
    end

    def session_path(item) = study_room_session_path(@access.kind, @access.room, item)
  end
end

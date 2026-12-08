require "test_helper"

# Chantier ux-salle-de-revision, lot X : les exercices d'une leçon dans « Ma classe » et dans les salles privées de l'élève.
class Classroom::StudyRoomLessonsTest < ActionDispatch::IntegrationTest
  setup do
    @course = create_course
    @classroom = create_classroom(level: @course.level, series: @course.series, study_room_pilot: true)
    @student = create_student(classroom: @classroom)
    @notion = create_essential(course: @course)
    @exercise = create_exercise(essential: @notion)
    @sheet = "notion-#{@notion.slug}"
    @private_room = Orm::PrivateStudyRoom.create!(owner: @student, name: "Salle du soir")
    @stranger = create_student(classroom: create_classroom(level: @course.level, series: @course.series, study_room_pilot: true))
    @foreign_room = Orm::PrivateStudyRoom.create!(owner: @stranger, name: "Salle des autres")
  end

  test "scheduling from a lesson walks through course, sheet then exercises in Ma classe" do
    sign_in_as @student
    get new_study_room_session_path("classe", @classroom)
    assert_select "a[href=?]", new_study_room_session_path("classe", @classroom, from: "lesson")

    get new_study_room_session_path("classe", @classroom, from: "lesson")
    assert_response :ok
    assert_select "a[href=?]", new_study_room_session_path("classe", @classroom, course_slug: @course.slug)

    get new_study_room_session_path("classe", @classroom, course_slug: @course.slug)
    assert_response :ok
    assert_select "a[href=?]", new_study_room_session_path("classe", @classroom, course_slug: @course.slug, sheet: @sheet)

    get new_study_room_session_path("classe", @classroom, course_slug: @course.slug, sheet: @sheet)
    assert_response :ok
    assert_select "select[name=exercise_public_id] option[value=?]", @exercise.public_id
  end

  test "a student schedules lesson exercises in their own private room" do
    sign_in_as @student
    get new_study_room_session_path("privees", @private_room, from: "lesson")
    assert_response :ok
    assert_select "a[href=?]", new_study_room_session_path("privees", @private_room, course_slug: @course.slug)

    get new_study_room_session_path("privees", @private_room, course_slug: @course.slug, sheet: @sheet)
    assert_response :ok
    assert_select "select[name=exercise_public_id] option[value=?]", @exercise.public_id

    assert_difference "Orm::StudyRoomSession.count" do
      post study_room_sessions_path("privees", @private_room), params: session_params.merge(course_slug: @course.slug, sheet: @sheet, exercise_public_id: @exercise.public_id)
    end
    item = Orm::StudyRoomSession.last
    assert_equal @private_room.id, item.private_study_room_id
    assert_equal [ @exercise.public_id ], item.exercise_public_ids
  end

  test "the lesson sheet offers Ma classe and the private rooms of the student" do
    sign_in_as @student
    get study_room_lesson_targets_path(@course.slug, @sheet)
    assert_response :ok
    assert_select "a[href=?]", new_study_room_session_path("classe", @classroom, course_slug: @course.slug, sheet: @sheet)
    assert_select "a[href=?]", new_study_room_session_path("privees", @private_room, course_slug: @course.slug, sheet: @sheet)
    assert_select "a[href=?]", new_study_room_session_path("privees", @foreign_room, course_slug: @course.slug, sheet: @sheet), count: 0
  end

  test "the lesson sheet offers no target for an unknown sheet and is not found outside the level of the student" do
    sign_in_as @student
    get study_room_lesson_targets_path(@course.slug, "notion-inconnue")
    assert_response :ok
    assert_select "#study_room_targets", text: /#{Regexp.escape(I18n.t("study_rooms.no_targets"))}/
    assert_select "#study_room_private_targets", count: 0
    assert_select "a[href=?]", new_study_room_session_path("classe", @classroom, course_slug: @course.slug, sheet: "notion-inconnue"), count: 0

    other = create_course(level: create_level(name: "Autre niveau"))
    get study_room_lesson_targets_path(other.slug, @sheet)
    assert_response :not_found
  end

  test "a student of two pilot classes only picks a course whose level and series belong to one same class" do
    level1 = create_level(name: "Niveau un")
    level2 = create_level(name: "Niveau deux")
    series1 = create_series
    series2 = create_series
    first = create_classroom(level: level1, series: series1, study_room_pilot: true)
    second = create_classroom(level: level2, series: series2, study_room_pilot: true)
    student = create_student(classroom: first)
    Orm::ClassroomStudent.create!(classroom: second, student:, primary: false, joined_at: Time.current, joined_via: "standard")
    room = Orm::PrivateStudyRoom.create!(owner: student, name: "Deux classes")
    crossed = create_course(level: level1, series: series2)
    normal = create_course(level: level1, series: series1)
    sign_in_as student

    get new_study_room_session_path("privees", room, course_slug: normal.slug)
    assert_response :ok
    get new_study_room_session_path("privees", room, course_slug: crossed.slug)
    assert_response :not_found
  end

  test "a private room the student does not belong to refuses the lesson form and the publication" do
    sign_in_as @student
    get new_study_room_session_path("privees", @foreign_room, from: "lesson")
    assert_response :not_found
    assert_no_difference "Orm::StudyRoomSession.count" do
      post study_room_sessions_path("privees", @foreign_room), params: session_params.merge(course_slug: @course.slug, sheet: @sheet)
    end
    assert_response :not_found
  end

  test "a lesson outside the level of the student is refused in a private room" do
    other = create_course(level: create_level(name: "Autre niveau"))
    sign_in_as @student
    get new_study_room_session_path("privees", @private_room, course_slug: other.slug)
    assert_response :not_found
  end

  test "a teacher picks a lesson of their material and the sheets list devoirs and an empty course" do
    teacher = create_teacher(classrooms: [ @classroom ], material: @course.material)
    subject = create_subject(course: @course)
    create_exercise(course: @course, subject:)
    empty = create_course(level: @course.level, series: @course.series, material: @course.material)
    foreign = create_course(level: @course.level, series: @course.series)
    sign_in_as teacher
    get new_study_room_session_path("classe", @classroom, from: "lesson")
    assert_select "a[href=?]", new_study_room_session_path("classe", @classroom, course_slug: @course.slug)
    assert_select "a[href=?]", new_study_room_session_path("classe", @classroom, course_slug: foreign.slug), count: 0

    get new_study_room_session_path("classe", @classroom, course_slug: @course.slug)
    assert_select "a[href=?]", new_study_room_session_path("classe", @classroom, course_slug: @course.slug, sheet: "sujet-#{subject.position}")
    get new_study_room_session_path("classe", @classroom, course_slug: empty.slug)
    assert_response :ok
    assert_select "body", /aucune fiche/
    get new_study_room_session_path("classe", @classroom, course_slug: foreign.slug)
    assert_response :not_found
  end

  test "a student without a pilot classroom has no lesson step in their private room" do
    loner = create_student(classroom: create_classroom(level: @course.level, series: @course.series))
    room = Orm::PrivateStudyRoom.create!(owner: loner, name: "Sans classe pilote")
    sign_in_as loner
    get new_study_room_session_path("privees", room)
    assert_response :ok
    assert_select "a[href=?]", new_study_room_session_path("privees", room, from: "lesson"), count: 0
    get new_study_room_session_path("privees", room, from: "lesson")
    assert_response :not_found
  end

  test "a guest without an account gets no lesson step and cannot schedule from a lesson" do
    sign_in_as @student
    post issue_private_study_room_path(@private_room), params: { role: "teacher", guest_name: "Professeur invité" }
    code = URI.decode_www_form(URI.parse(css_select("#study-room-invite-link").first["value"]).query).to_h.fetch("code")
    sign_out
    post study_room_invitation_path, params: { code: }

    get new_study_room_session_path("invite", @private_room, from: "lesson")
    assert_response :not_found
    get new_study_room_session_path("invite", @private_room, course_slug: @course.slug, sheet: @sheet)
    assert_response :not_found
    assert_no_difference "Orm::StudyRoomSession.count" do
      post study_room_sessions_path("invite", @private_room), params: session_params.merge(course_slug: @course.slug, sheet: @sheet, exercise_public_id: @exercise.public_id)
    end
    assert_response :not_found
  end

  test "an unpublished course or a course of another series is refused in a private room" do
    draft = create_course(level: @course.level, material: @course.material, status: "draft")
    other_series = create_course(level: @course.level, material: @course.material, series: create_series)
    sign_in_as @student
    [ draft, other_series ].each do |course|
      notion = create_essential(course:)
      exercise = create_exercise(essential: notion)
      sheet = "notion-#{notion.slug}"
      get new_study_room_session_path("privees", @private_room, course_slug: course.slug)
      assert_response :not_found, course.name
      get new_study_room_session_path("privees", @private_room, course_slug: course.slug, sheet:)
      assert_response :not_found, course.name
      assert_no_difference "Orm::StudyRoomSession.count" do
        post study_room_sessions_path("privees", @private_room), params: session_params.merge(course_slug: course.slug, sheet:, exercise_public_id: exercise.public_id)
      end
      assert_response :not_found, course.name
    end
  end

  private

  def session_params
    { title: "Révision", instructions: "", starts_at: 10.minutes.from_now.strftime("%Y-%m-%dT%H:%M"),
      ends_at: 30.minutes.from_now.strftime("%Y-%m-%dT%H:%M") }
  end
end

require "test_helper"

class Classroom::StudyRoomActivityTest < ActionDispatch::IntegrationTest
  setup do
    @course = create_course
    @classroom = create_classroom(level: @course.level, series: @course.series, study_room_pilot: true)
    @student = create_student(classroom: @classroom)
    @peer = create_student(classroom: @classroom)
    @teacher = create_teacher(classrooms: [ @classroom ], material: @course.material)
    @private_room = Orm::PrivateStudyRoom.create!(owner: @student, name: "Salle du soir")
  end

  test "a student publishes a custom session and a peer joins voluntarily and only once" do
    sign_in_as @student
    get new_study_room_session_path("classe", @classroom)
    assert_response :ok
    assert_select "textarea[name='questions[0][prompt]']"
    assert_difference "Orm::StudyRoomSession.count" do
      post study_room_sessions_path("classe", @classroom), params: custom_session
    end
    item = Orm::StudyRoomSession.last
    assert_equal @student.id, item.organizer_id
    assert_empty item.participations
    assert_equal "true_false", item.custom_questions.first.fetch("type")

    sign_in_as @peer
    path = study_room_session_path("classe", @classroom, item)
    get path
    assert_response :ok
    assert_select "h2", "Consignes"
    assert_select "body", /Prends ton cahier/
    assert_no_match "Une réponse réservée", response.body
    assert_difference "item.participations.count", 1 do
      2.times do
        post join_study_room_session_path("classe", @classroom, item)
        assert_redirected_to path
      end
    end

    sign_in_as @teacher
    delete remove_study_room_participant_path("classe", @classroom, item, @peer)
    assert_equal @teacher.id, item.participations.first.reload.removed_by_id
    sign_in_as @peer
    post join_study_room_session_path("classe", @classroom, item)
    assert_response :forbidden
  end

  test "both kinds of lesson sheet offer publication while rejecting exercises outside that sheet" do
    notion = create_essential(course: @course)
    interro = create_exercise(essential: notion)
    subject = create_subject(course: @course)
    devoir = create_exercise(course: @course, subject:)
    sign_in_as @student
    { "notion-#{notion.slug}" => interro, "sujet-#{subject.position}" => devoir }.each do |sheet, exercise|
      get course_sheet_path(@course.slug, sheet)
      assert_select "a[href=?]", study_room_lesson_targets_path(@course.slug, sheet)
      get study_room_lesson_targets_path(@course.slug, sheet)
      assert_response :ok
      assert_select "a", @classroom.name

      inputs = custom_session.except(:questions).merge(course_slug: @course.slug, sheet:, exercise_public_id: exercise.public_id)
      post study_room_sessions_path("classe", @classroom), params: inputs
      assert_response :see_other
      assert_equal [ exercise.public_id ], Orm::StudyRoomSession.last.exercise_public_ids
      invalid = inputs.merge(exercise_public_id: exercise == interro ? devoir.public_id : interro.public_id)
      assert_no_difference "Orm::StudyRoomSession.count" do
        post study_room_sessions_path("classe", @classroom), params: invalid
      end
      assert_response :not_found
    end
  end

  test "a guest publishes in the invited room and is refused elsewhere and after revocation" do
    sign_in_as @student
    post issue_private_study_room_path(@private_room), params: { role: "teacher", guest_name: "Professeur invité" }
    assert_response :created
    code = URI.decode_www_form(URI.parse(css_select("#study-room-invite-link").first["value"]).query).to_h.fetch("code")
    invitation = @private_room.invitations.last
    sign_out
    post study_room_invitation_path, params: { code: }
    assert_redirected_to guest_study_room_path(@private_room)
    post study_room_sessions_path("invite", @private_room), params: custom_session
    assert_response :see_other
    assert_equal invitation.id, Orm::StudyRoomSession.last.organizer_invitation_id

    invitation.update!(revoked_at: Time.current)
    post study_room_sessions_path("invite", @private_room), params: custom_session
    assert_response :not_found
    get study_room_recreation_path("invite", @private_room)
    assert_response :not_found
  end

  test "Récré allows replies and throttles writes, closes at the start and reopens at the end" do
    travel_to Time.zone.local(2026, 12, 7, 20, 0) do
      sign_in_as @student
      post study_room_sessions_path("classe", @classroom), params: custom_session
      assert_response :see_other
      item = Orm::StudyRoomSession.last
      path = study_room_recreation_path("classe", @classroom)
      post path, params: { post_kind: "announcement", body: "Annonce interdite" }
      assert_response :forbidden
      post path, params: { post_kind: "message", body: "Premier message" }
      first = Orm::StudyRoomPost.last
      assert_no_difference "Orm::StudyRoomPost.count" do
        post path, params: { post_kind: "message", body: "Trop vite" }
      end

      sign_in_as @teacher
      post path, params: { post_kind: "announcement", body: "Annonce du professeur" }
      assert_response :see_other
      post path, params: { post_kind: "message", body: "Réponse", reply_to: first.public_id }
      assert_equal first, Orm::StudyRoomPost.last.reply_to
      get path
      assert_select "body", /Annonce du professeur/
      assert_select "body", /Premier message/

      travel_to item.starts_at
      assert_no_difference "Orm::StudyRoomPost.count" do
        post path, params: { post_kind: "message", body: "Composition commencée" }
      end
      get path
      assert_select "textarea#recreation-message", count: 0

      travel_to item.ends_at
      post path, params: { post_kind: "message", body: "C’est fini", subject: item.public_id }
      assert_equal item, Orm::StudyRoomPost.last.study_room_session
      get path
      assert_select "textarea#recreation-message"
    end
  end

  test "room-scoped moderation supports team reports and the assigned teacher can suspend a student" do
    sign_in_as @student
    path = study_room_recreation_path("classe", @classroom)
    post path, params: { post_kind: "message", body: "Message à modérer" }
    message = Orm::StudyRoomPost.last

    sign_in_as @peer
    delete hide_study_room_post_path("classe", @classroom, message)
    assert_response :forbidden
    post report_study_room_post_path("classe", @classroom, message)
    assert_response :see_other
    assert_equal @peer.id, Orm::StudyRoomReport.last.reporter_id

    sign_in_as @teacher
    patch mute_study_room_author_path("classe", @classroom, message)
    assert_response :see_other
    assert_equal @teacher.id, Orm::StudyRoomMute.last.teacher_id
    sign_in_as @student
    assert_no_difference "Orm::StudyRoomPost.count" do
      post path, params: { post_kind: "message", body: "Message suspendu" }
    end

    team = create_team_member
    sign_in_as team
    get teams_study_room_reports_path
    assert_select "li", /Message à modérer/
    patch teams_study_room_report_path(message), params: { operation: "hide" }
    assert_equal team.id, message.reload.hidden_by_id
    assert_equal team.id, Orm::StudyRoomReport.last.resolved_by_id
    sign_in_as @peer
    get path
    assert_no_match "Message à modérer", response.body
  end

  private

  def custom_session
    {
      title: "Révision du soir", instructions: "Prends ton cahier",
      starts_at: 10.minutes.from_now.strftime("%Y-%m-%dT%H:%M"), ends_at: 30.minutes.from_now.strftime("%Y-%m-%dT%H:%M"),
      questions: { "0" => { type: "true_false", prompt: "Une réponse réservée", details: "" } }
    }
  end
end

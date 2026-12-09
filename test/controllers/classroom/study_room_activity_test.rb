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
      assert_select "input[name=post_kind][value=message]", count: 0
      assert_select "input[name=post_kind][value=announcement]"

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

  test "the Récré asks an anonymous visitor to sign in and a team account to verify its second factor" do
    get study_room_recreation_path("classe", @classroom)
    assert_redirected_to new_session_path

    member = create_team_member
    post session_path, params: { session: { contact: member.contact, pin: "2468" } }
    get study_room_recreation_path("classe", @classroom)
    assert_redirected_to new_identity_second_factor_path
  end

  test "the Récré composer targets the message being answered or the session being discussed" do
    sign_in_as @student
    post study_room_sessions_path("classe", @classroom), params: custom_session
    item = Orm::StudyRoomSession.last
    path = study_room_recreation_path("classe", @classroom)
    post path, params: { post_kind: "message", body: "Un message" }
    message = Orm::StudyRoomPost.last

    sign_in_as @peer
    get path, params: { reply_to: message.public_id }
    assert_select "input[name=reply_to][value=?]", message.public_id
    assert_select "input[name=subject]", count: 0
    get path, params: { subject: item.public_id }
    assert_select "input[name=subject][value=?]", item.public_id
    assert_select "input[name=reply_to]", count: 0
  end

  test "the Récré refuses unknown kinds, empty bodies, mixed targets and unknown targets" do
    sign_in_as @student
    path = study_room_recreation_path("classe", @classroom)
    invalid = I18n.t("classroom.study_room_posts.feedback.invalid")
    assert_no_difference "Orm::StudyRoomPost.count" do
      post path, params: { post_kind: "poster", body: "Genre inconnu" }
      assert_response :unprocessable_content

      post path, params: { post_kind: "message", body: "   " }
      assert_redirected_to path
      assert_equal invalid, flash[:alert]

      post path, params: { post_kind: "message", body: "Deux cibles", reply_to: "x", subject: "y" }
      assert_redirected_to path
      assert_equal invalid, flash[:alert]

      post path, params: { post_kind: "message", body: "Cible inconnue", reply_to: "inconnu" }
      assert_response :not_found
      post path, params: { post_kind: "message", body: "Séance inconnue", subject: "inconnue" }
      assert_response :not_found

      sign_in_as @teacher
      post path, params: { post_kind: "announcement", body: "Annonce ciblée", reply_to: "x" }
      assert_redirected_to path
      assert_equal invalid, flash[:alert]
    end
  end

  test "a teacher hides a message once and a hidden or unknown message is not found" do
    sign_in_as @student
    path = study_room_recreation_path("classe", @classroom)
    post path, params: { post_kind: "message", body: "Message à masquer" }
    message = Orm::StudyRoomPost.last

    sign_in_as @teacher
    delete hide_study_room_post_path("classe", @classroom, message)
    assert_redirected_to path
    assert_equal @teacher.id, message.reload.hidden_by_id
    delete hide_study_room_post_path("classe", @classroom, message)
    assert_response :not_found
    delete hide_study_room_post_path("classe", @classroom, "inconnu")
    assert_response :not_found
  end

  test "a guest cannot report, and only a teacher can suspend a student author" do
    message = Orm::StudyRoomPost.create!(private_study_room: @private_room, author: @student, kind: "message", body: "Dans la salle privée")
    sign_in_as @student
    post issue_private_study_room_path(@private_room), params: { role: "teacher", guest_name: "Professeur invité" }
    code = URI.decode_www_form(URI.parse(css_select("#study-room-invite-link").first["value"]).query).to_h.fetch("code")
    sign_out
    post study_room_invitation_path, params: { code: }
    assert_no_difference "Orm::StudyRoomReport.count" do
      post report_study_room_post_path("invite", @private_room, message)
    end
    assert_response :forbidden

    official = Orm::StudyRoomPost.create!(classroom: @classroom, author: @student, kind: "message", body: "Dans la classe")
    by_teacher = Orm::StudyRoomPost.create!(classroom: @classroom, author: @teacher, kind: "message", body: "Du professeur")
    sign_in_as @peer
    patch mute_study_room_author_path("classe", @classroom, official)
    assert_response :forbidden
    sign_in_as @teacher
    patch mute_study_room_author_path("classe", @classroom, by_teacher)
    assert_response :forbidden
    assert_equal 0, Orm::StudyRoomMute.count
  end

  test "the Récré gives up when the room access disappears or shrinks between the check and the lock" do
    sign_in_as @student
    path = study_room_recreation_path("classe", @classroom)
    post path, params: { post_kind: "message", body: "Premier" }
    message = Orm::StudyRoomPost.last

    sign_in_as @peer
    with_second_access(->(_) { nil }) do
      assert_no_difference "Orm::StudyRoomPost.count" do
        post path, params: { post_kind: "message", body: "Accès perdu" }
      end
      assert_response :not_found
    end

    sign_in_as @teacher
    with_second_access(->(_) { nil }) { delete hide_study_room_post_path("classe", @classroom, message) }
    assert_response :not_found
    assert_nil message.reload.hidden_at
    with_second_access(->(access) { access.with(moderator: false) }) { delete hide_study_room_post_path("classe", @classroom, message) }
    assert_response :forbidden
    assert_nil message.reload.hidden_at
    with_second_access(->(access) { message.update!(hidden_at: 1.minute.ago); access }) do
      delete hide_study_room_post_path("classe", @classroom, message)
    end
    assert_redirected_to path
    assert_nil message.reload.hidden_by_id

    visible = Orm::StudyRoomPost.create!(classroom: @classroom, author: @student, kind: "message", body: "Encore visible")
    with_second_access(->(access) { access.with(actor: access.actor.with(role: :student)) }) { patch mute_study_room_author_path("classe", @classroom, visible) }
    assert_response :forbidden
    assert_equal 0, Orm::StudyRoomMute.count
    sign_in_as @peer
    with_second_access(->(access) { visible.update!(hidden_at: 1.minute.ago); access }) do
      assert_no_difference "Orm::StudyRoomReport.count" do
        post report_study_room_post_path("classe", @classroom, visible)
      end
    end
    assert_response :not_found
  end

  test "a teacher reads a session with its participants while only students join and only teachers remove" do
    sign_in_as @student
    post study_room_sessions_path("classe", @classroom), params: custom_session
    item = Orm::StudyRoomSession.last
    sign_in_as @peer
    post join_study_room_session_path("classe", @classroom, item)
    delete remove_study_room_participant_path("classe", @classroom, item, @peer)
    assert_response :forbidden

    sign_in_as @teacher
    get study_room_session_path("classe", @classroom, item)
    assert_response :ok
    assert_select "#study_room_participants", 1
    post join_study_room_session_path("classe", @classroom, item)
    assert_response :forbidden
    delete remove_study_room_participant_path("classe", @classroom, item, create_student)
    assert_response :not_found
    delete remove_study_room_participant_path("classe", @classroom, item, @peer)
    removed_at = item.participations.first.reload.removed_at
    assert removed_at
    travel 1.minute
    delete remove_study_room_participant_path("classe", @classroom, item, @peer)
    assert_redirected_to study_room_session_path("classe", @classroom, item)
    assert_equal removed_at, item.participations.first.reload.removed_at

    get study_room_session_path("classe", @classroom, "inconnue")
    assert_response :not_found
  end

  test "joining is refused once the session is over or when the room access is lost" do
    travel_to Time.zone.local(2026, 12, 7, 20, 0) do
      sign_in_as @student
      post study_room_sessions_path("classe", @classroom), params: custom_session
      item = Orm::StudyRoomSession.last
      sign_in_as @peer
      with_second_access(->(_) { nil }) { post join_study_room_session_path("classe", @classroom, item) }
      assert_response :not_found
      travel_to item.ends_at
      post join_study_room_session_path("classe", @classroom, item)
      assert_response :conflict
      assert_empty item.participations
    end
  end

  test "an invalid, late or vanished publication is refused and nothing is saved" do
    sign_in_as @student
    path = study_room_sessions_path("classe", @classroom)
    assert_no_difference "Orm::StudyRoomSession.count" do
      post path, params: custom_session.merge(title: "")
      assert_response :unprocessable_content
      assert_equal I18n.t("classroom.study_room_sessions.invalid"), flash[:alert]
      post path, params: custom_session.except(:ends_at)
      assert_response :unprocessable_content
      post path, params: custom_session.merge(starts_at: "2026-02-30T10:00")
      assert_response :unprocessable_content
      post path, params: custom_session.merge(starts_at: "2026-13-01T10:00")
      assert_response :unprocessable_content
      with_second_access(->(_) { nil }) { post path, params: custom_session }
      assert_response :not_found
      with_second_access(->(access) { travel_to 20.minutes.from_now; access }) { post path, params: custom_session }
      assert_response :unprocessable_content
    end
  end

  test "custom questions can be sent as a list of rows" do
    sign_in_as @student
    assert_difference "Orm::StudyRoomSession.count" do
      post study_room_sessions_path("classe", @classroom),
           params: custom_session.except(:questions).merge(questions: [ { type: "true_false", prompt: "Vrai ou faux ?", details: "" } ])
    end
    assert_equal [ "Vrai ou faux ?" ], Orm::StudyRoomSession.last.custom_questions.map { it["prompt"] }
  end

  private

  # Rejoue la résolution de l'accès : le premier appel (le before_action) est réel, le second (sous le verrou de la
  # salle) est transformé par le bloc, comme si les droits avaient changé entre-temps.
  def with_second_access(change)
    klass = Queries::Classroom::StudyRoomAccessQuery
    original = klass.instance_method(:call)
    calls = 0
    klass.define_method(:call) do |**arguments|
      calls += 1
      access = original.bind_call(self, **arguments)
      calls == 1 ? access : change.call(access)
    end
    yield
  ensure
    klass.define_method(:call, original)
  end

  def custom_session
    {
      title: "Révision du soir", instructions: "Prends ton cahier",
      starts_at: 10.minutes.from_now.strftime("%Y-%m-%dT%H:%M"), ends_at: 30.minutes.from_now.strftime("%Y-%m-%dT%H:%M"),
      questions: { "0" => { type: "true_false", prompt: "Une réponse réservée", details: "" } }
    }
  end
end

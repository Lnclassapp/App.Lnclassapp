require "test_helper"

# Lot E5 (pilotage-produit), ADR-XXXX-evenements-d-usage-v2 §4.2 : les Révisions écrivent leurs faits par leurs use cases, une fois par
# salle et par membre, avec le genre de salle et la taille seulement (ni nom de salle, ni titre, ni message). Un refus n'écrit rien.
class Classroom::StudyRoomUsageEventsTest < ActionDispatch::IntegrationTest
  setup do
    @course = create_course
    @classroom = create_classroom(level: @course.level, series: @course.series, study_room_pilot: true)
    @student = create_student(classroom: @classroom)
    @peer = create_student(classroom: @classroom)
    @teacher = create_teacher(classrooms: [ @classroom ], material: @course.material)
    @room = Orm::PrivateStudyRoom.create!(owner: @student, name: "Salle du soir")
  end

  def events(name) = Orm::AnalyticsEvent.where(name:)

  # --- study_room_created --------------------------------------------------------------------------------------------------

  test "créer une salle privée écrit study_room_created : élève, genre private, taille 1, sans le nom de la salle" do
    sign_in_as @peer

    post private_study_rooms_path, params: { name: "Mathématiques ensemble" }

    room = Orm::PrivateStudyRoom.find_by!(owner: @peer)
    event = events("study_room_created").sole
    assert_equal [ @peer.id, "student", nil, "srcreated:#{room.id}", { "kind" => "private", "size" => 1 } ],
                 [ event.user_id, event.role, event.school_id, event.dedup_key, event.properties ]
    assert_no_match(/Mathématiques/, event.properties.to_s)
  end

  test "une salle refusée ou au nom invalide n'écrit pas study_room_created" do
    sign_in_as create_student(classroom: create_classroom)
    post private_study_rooms_path, params: { name: "Hors pilote" }
    assert_response :forbidden

    sign_in_as @peer
    post private_study_rooms_path, params: { name: "" }
    assert_response :see_other

    assert_equal 0, events("study_room_created").count
  end

  # --- study_room_joined ---------------------------------------------------------------------------------------------------

  test "rejoindre une salle privée par son lien écrit study_room_joined : une fois par salle et membre, genre et taille" do
    sign_in_as @student
    code = issue("student")
    sign_in_as @peer

    2.times { post study_room_invitation_path, params: { code: } }

    event = events("study_room_joined").sole
    assert_equal [ @peer.id, "student", "srjoin:private:#{@room.id}:#{@peer.id}", { "kind" => "private", "size" => 2 } ],
                 [ event.user_id, event.role, event.dedup_key, event.properties ]
  end

  test "le propriétaire, l'enseignant invité, un lien inconnu et un visiteur n'écrivent pas study_room_joined" do
    sign_in_as @student
    student_code = issue("student")
    post study_room_invitation_path, params: { code: student_code }
    teacher_code = issue("teacher", "Mme Koffi")
    sign_out

    post study_room_invitation_path, params: { code: teacher_code }
    assert_redirected_to guest_study_room_path(@room)
    post study_room_invitation_path, params: { code: "inconnu" }
    assert_response :not_found
    post study_room_invitation_path, params: { code: student_code }
    assert_redirected_to new_session_path

    assert_equal 0, events("study_room_joined").count
  end

  # --- study_room_reported -------------------------------------------------------------------------------------------------

  test "signaler un message de la classe écrit study_room_reported : genre classroom, une fois par message et auteur, sans le message" do
    message = Orm::StudyRoomPost.create!(classroom: @classroom, author: @student, kind: "message", body: "Texte à signaler 0700000000")
    sign_in_as @peer

    2.times { post report_study_room_post_path("classe", @classroom, message) }

    assert_response :see_other
    event = events("study_room_reported").sole
    assert_equal [ @peer.id, "student", @classroom.id, "srrep:#{message.id}:#{@peer.id}", { "kind" => "classroom" } ],
                 [ event.user_id, event.role, event.classroom_id, event.dedup_key, event.properties ]
    assert_no_match(/Texte|0700000000/, event.properties.to_s)
  end

  test "signaler un message d'une salle privée écrit study_room_reported avec le genre private" do
    message = Orm::StudyRoomPost.create!(private_study_room: @room, author: @student, kind: "message", body: "Dans la salle privée")
    Orm::PrivateStudyRoomMembership.create!(private_study_room: @room, student: @peer)
    sign_in_as @peer

    post report_study_room_post_path("privees", @room, message)

    assert_equal [ "private", nil ], events("study_room_reported").sole.then { [ it.properties["kind"], it.classroom_id ] }
  end

  test "un message masqué, une salle étrangère ou un visiteur n'écrivent pas study_room_reported" do
    message = Orm::StudyRoomPost.create!(classroom: @classroom, author: @student, kind: "message", body: "Masqué", hidden_at: Time.current, hidden_by: @teacher)
    sign_in_as @peer
    post report_study_room_post_path("classe", @classroom, message)
    assert_response :not_found

    visible = Orm::StudyRoomPost.create!(classroom: @classroom, author: @student, kind: "message", body: "Visible")
    sign_in_as create_student(classroom: create_classroom(study_room_pilot: true))
    post report_study_room_post_path("classe", @classroom, visible)
    assert_response :not_found
    sign_out
    post report_study_room_post_path("classe", @classroom, visible)

    assert_equal 0, events("study_room_reported").count
  end

  # --- study_room_session_completed ----------------------------------------------------------------------------------------

  test "la clôture d'une séance de classe écrit study_room_session_completed pour chaque élève qui a rendu une copie, une seule fois" do
    ends = Time.zone.now.change(usec: 0) + 30.minutes
    session = Orm::StudyRoomSession.create!(classroom: @classroom, organizer: @teacher, title: "Révision du soir", starts_at: ends - 30.minutes, ends_at: ends,
                                            custom_questions: [ { "type" => "written", "prompt" => "Explique", "details" => "" } ])
    [ @student, @peer ].each { Orm::StudyRoomParticipation.create!(study_room_session: session, student: it) }
    Orm::StudyRoomCopy.create!(study_room_session: session, student: @student, answers: { "q1" => "ok" }, revision: 1, saved_at: ends - 5.minutes)

    travel_to ends + 1.minute do
      2.times { Classroom::CloseStudyRoomSessionJob.perform_now(session.id) }
    end

    event = events("study_room_session_completed").sole
    assert_equal [ @student.id, "student", @classroom.school_id, @classroom.id, "src:#{session.id}:#{@student.id}", { "kind" => "classroom", "size" => 2 }, ends ],
                 [ event.user_id, event.role, event.school_id, event.classroom_id, event.dedup_key, event.properties, event.occurred_at ]
  end

  test "la clôture d'une séance de salle privée écrit study_room_session_completed avec le genre private et sans classe" do
    ends = Time.zone.now.change(usec: 0) + 30.minutes
    session = Orm::StudyRoomSession.create!(private_study_room: @room, organizer: @student, title: "Privée", starts_at: ends - 30.minutes, ends_at: ends,
                                            custom_questions: [ { "type" => "written", "prompt" => "Explique", "details" => "" } ])
    Orm::StudyRoomParticipation.create!(study_room_session: session, student: @student)
    Orm::StudyRoomParticipation.create!(study_room_session: session, student: @peer, removed_at: Time.current)
    Orm::StudyRoomCopy.create!(study_room_session: session, student: @student, revision: 1, saved_at: ends - 5.minutes)

    travel_to ends + 1.minute do
      Classroom::CloseStudyRoomSessionJob.perform_now(session.id)
    end

    event = events("study_room_session_completed").sole
    assert_equal [ nil, nil, { "kind" => "private", "size" => 1 } ], [ event.classroom_id, event.school_id, event.properties ]
  end

  test "une séance sans copie rendue ne s'écrit pas, ni la lecture d'une séance échue qui la clôt" do
    ends = Time.zone.now.change(usec: 0) + 30.minutes
    session = Orm::StudyRoomSession.create!(classroom: @classroom, organizer: @teacher, title: "Vide", starts_at: ends - 30.minutes, ends_at: ends,
                                            custom_questions: [ { "type" => "written", "prompt" => "Explique", "details" => "" } ])
    Orm::StudyRoomParticipation.create!(study_room_session: session, student: @student)
    sign_in_as @student

    travel_to ends + 1.minute do
      get study_room_session_path("classe", @classroom, session)
    end

    assert_not_nil session.reload.closed_at
    assert_equal 0, events("study_room_session_completed").count
  end

  private

  def issue(role, guest_name = nil)
    post issue_private_study_room_path(@room), params: { role:, guest_name: }
    assert_response :created
    URI.decode_www_form(URI.parse(css_select("#study-room-invite-link").first["value"]).query).to_h.fetch("code")
  end
end

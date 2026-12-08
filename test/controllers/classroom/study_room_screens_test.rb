require "test_helper"

# Écrans de la Salle de révision au format Wave (chantier ux-salle-de-revision) : shell, lignes plates, sections vides masquées.
class Classroom::StudyRoomScreensTest < ActionDispatch::IntegrationTest
  SHELL = "[data-controller~=offline-session]".freeze

  setup do
    @classroom = create_classroom(study_room_pilot: true)
    @student = create_student(classroom: @classroom)
    @teacher = create_teacher(classrooms: [ @classroom ])
    @room = Orm::PrivateStudyRoom.create!(owner: @student, name: "Salle du soir")
  end

  test "every activity screen of a signed-in student renders inside the shell" do
    sign_in_as @student
    [ study_room_path, classroom_study_room_path(@classroom), study_room_sessions_path("classe", @classroom),
      new_study_room_session_path("classe", @classroom), study_room_recreation_path("classe", @classroom),
      private_study_room_path(@room), study_room_invitation_path ].each do |path|
      get path
      assert_response :success, path
      assert_select SHELL, 1, path
      assert_select "main", 1, path
    end
  end

  test "a teacher reads the activity screens inside the shell too" do
    sign_in_as @teacher
    [ study_room_sessions_path("classe", @classroom), study_room_recreation_path("classe", @classroom) ].each do |path|
      get path
      assert_response :success
      assert_select SHELL, 1
    end
  end

  test "an anonymous visitor and a guest teacher keep the layout without shell" do
    sign_in_as @student
    post issue_private_study_room_path(@room), params: { role: "teacher", guest_name: "Mme Koffi" }
    code = URI.decode_www_form(URI.parse(css_select("#study-room-invite-link").first["value"]).query).to_h.fetch("code")
    sign_out

    get study_room_invitation_path
    assert_response :success
    assert_select SHELL, 0
    assert_select "main", 1
    get study_room_invitation_path(code: "inconnu")
    assert_response :not_found
    assert_select SHELL, 0

    post study_room_invitation_path, params: { code: }
    follow_redirect!
    assert_response :success
    assert_select SHELL, 0
    get study_room_sessions_path("invite", @room)
    assert_response :success
    assert_select SHELL, 0
  end

  test "the room home lists flat rows, hides empty sections and keeps the name field inside its column" do
    sign_in_as @student
    get study_room_path
    assert_select "#study_room_classrooms li a", text: /#{Regexp.escape(@classroom.name)}/
    assert_select "#study_room_private li a", text: /Salle du soir/
    assert_select "a[href=?]", study_room_invitation_path
    assert_select "input[name=name].w-full"
    assert_select "#inner_back", 0
    assert_select "h1", text: "Révisions"
    assert_select "div.bg-mist"
    assert_select "aside nav a[href=?]", study_room_path
    assert_select "main ul.divide-y", 0

    @room.destroy!
    get study_room_path
    assert_select "#study_room_private", 0
    assert_select "body", text: /Aucune salle privée/, count: 0
  end

  test "the classroom screen shows two flat rows with their values and the next session first" do
    sign_in_as @student
    get classroom_study_room_path(@classroom)
    assert_response :success
    assert_select "#inner_back"
    assert_select "#study_room_activities li a[href=?]", study_room_sessions_path("classe", @classroom)
    assert_select "#study_room_activities li a[href=?]", study_room_recreation_path("classe", @classroom)
    assert_select "#study_room_next", 0
    assert_select "nav .ui-button", 0

    Orm::StudyRoomSession.create!(classroom: @classroom, title: "Fractions", starts_at: 1.day.from_now, ends_at: 1.day.from_now + 1.hour,
                                  organizer_id: @teacher.id,
                                  custom_questions: [ { "type" => "written", "prompt" => "Q1", "details" => "" } ])
    get classroom_study_room_path(@classroom)
    assert_select "#study_room_next", text: /Fractions/
  end

  test "empty sections are absent on the sessions and recreation screens" do
    sign_in_as @student
    get study_room_recreation_path("classe", @classroom)
    assert_select "body", text: /Aucune annonce/, count: 0
    assert_select "#room-announcements", 0
    assert_select "#room-messages", 0
    # Lot Y : un fil vide dit une seule ligne d'état, au-dessus du champ d'envoi.
    assert_select "#room-empty", text: "Aucun message pour l’instant"
    assert_select "form textarea#recreation-message"

    get study_room_sessions_path("classe", @classroom)
    assert_select "body", text: /Aucune séance programmée/, count: 1
    assert_select "a[href=?]", new_study_room_session_path("classe", @classroom)

    Orm::StudyRoomSession.create!(classroom: @classroom, title: "Fractions", starts_at: 1.day.from_now, ends_at: 1.day.from_now + 1.hour,
                                  organizer_id: @teacher.id,
                                  custom_questions: [ { "type" => "written", "prompt" => "Q1", "details" => "" } ])
    get study_room_sessions_path("classe", @classroom)
    assert_select "body", text: /Aucune séance programmée/, count: 0
    assert_select "#study_room_upcoming li a", text: /Fractions/
  end

  test "the room home of a teacher is a first-level screen on a grey background with the side menu" do
    sign_in_as @teacher
    get study_room_path
    assert_response :success
    assert_select "#inner_back", 0
    assert_select "div.bg-mist #study_room_classrooms"
    assert_select "#study_room_classrooms li a", text: /#{Regexp.escape(@classroom.name)}/
    assert_select "aside nav a[href=?]", study_room_path
  end

  test "a signed-in teacher holding a guest cookie still reads the guest screens without shell" do
    sign_in_as @student
    post issue_private_study_room_path(@room), params: { role: "teacher", guest_name: "Mme Koffi" }
    code = URI.decode_www_form(URI.parse(css_select("#study-room-invite-link").first["value"]).query).to_h.fetch("code")
    sign_out
    post study_room_invitation_path, params: { code: }
    sign_in_as @teacher

    get study_room_sessions_path("invite", @room)
    assert_response :success
    assert_select SHELL, 0
    get guest_study_room_path(@room)
    assert_response :success
    assert_select SHELL, 0
  end

  test "a teacher without school gets no shell and no error on the study room screens" do
    sign_in_as create_teacher(school: nil)

    get study_room_invitation_path
    assert_response :success
    assert_select SHELL, 0
    get study_room_sessions_path("classe", @classroom)
    assert_response :not_found
    assert_select SHELL, 0
  end

  test "the classroom values count upcoming sessions and visible announcements, and show no figure without data" do
    sign_in_as @student
    get classroom_study_room_path(@classroom)
    assert_select "#study_room_activities .tabular-nums", 0

    schedule_session("A", 1.day.from_now)
    schedule_session("B", 2.days.from_now)
    schedule_session("Passée", 2.days.ago)
    Orm::StudyRoomPost.create!(classroom: @classroom, kind: "announcement", body: "Annonce", author_id: @teacher.id)
    Orm::StudyRoomPost.create!(classroom: @classroom, kind: "message", body: "Masqué", author_id: @student.id, hidden_at: Time.current)
    get classroom_study_room_path(@classroom)
    values = css_select("#study_room_activities li").to_h { [ it.css("span.block").first.text.strip, it.css(".tabular-nums").text.strip ] }
    assert_equal({ "Séances" => "2", "Messages" => "1" }, values)
  end

  test "four upcoming sessions fold the last row behind « Voir plus (1) », while four messages are all read" do
    4.times { |index| schedule_session("Séance #{index}", (index + 1).days.from_now) }
    4.times { |index| Orm::StudyRoomPost.create!(classroom: @classroom, kind: "message", body: "Message #{index}", author_id: @student.id) }
    sign_in_as @student

    get study_room_sessions_path("classe", @classroom)
    assert_select "#study_room_upcoming li", 4
    assert_select "#study_room_upcoming li[hidden]", 1
    assert_select "#study_room_upcoming button", text: "Voir plus (1)"

    # Une discussion en bulles se lit en entier, du plus ancien au plus récent : plus de « Voir plus » sur les messages.
    get study_room_recreation_path("classe", @classroom)
    assert_select "#room-messages li", 4
    assert_select "#room-messages li[hidden]", 0
    assert_select "#room-messages button", text: /Voir plus/, count: 0
    assert_equal (0..3).map { "Message #{it}" }, css_select("#room-messages li summary > span.break-words").map { it.text.strip }
  end

  test "lot Y : the join button uses the primary button classes" do
    session = schedule_session("Fractions", 1.day.from_now)
    sign_in_as @student
    get study_room_session_path("classe", @classroom, session)
    assert_select "form[action=?] button.ui-button.ui-button-primary", join_study_room_session_path("classe", @classroom, session)
    assert_select ".ln-btn", 0
  end

  test "lot Y : a teacher's inner screen has the grey fixed background and the white card" do
    session = schedule_session("Fractions", 1.day.from_now)
    sign_in_as @teacher
    get study_room_session_path("classe", @classroom, session)
    assert_select "div.fixed.bg-mist"
    assert_select "section.bg-white"
  end

  test "lot Y : the announcement card is folded behind « Publier une annonce » and the thread ends on a scroll anchor" do
    Orm::StudyRoomPost.create!(classroom: @classroom, kind: "message", body: "Salut", author_id: @student.id)
    sign_in_as @teacher
    get study_room_recreation_path("classe", @classroom)
    assert_select "details#room-announcement-form:not([open]) summary", text: "Publier une annonce"
    assert_select "details#room-announcement-form textarea#recreation-announcement"
    assert_select "[data-controller=?]", "classroom--scroll-end"
    assert_select "#study_room_composer textarea#recreation-message"
  end

  test "lot Y : the room list of a teacher folds the fourth class behind « Voir plus (1) »" do
    3.times { Orm::TeacherClassroom.create!(teacher: @teacher, classroom: create_classroom(study_room_pilot: true, school: @classroom.school)) }
    sign_in_as @teacher
    get study_room_path
    assert_select "#study_room_classrooms li", 4
    assert_select "#study_room_classrooms li[hidden]", 1
    assert_select "#study_room_classrooms button", text: "Voir plus (1)"
  end

  test "lot Y : on the Messages tab toasts sit at the bottom on a phone, never over the header" do
    sign_in_as @student
    get study_room_recreation_path("classe", @classroom)
    assert_select "#toasts.bottom-24.sm\\:bottom-0"
    assert_select "#toasts.top-0", 0
    # Hors de l’onglet Messages (une séance, puis l’accueil de l’élève), le toast reste en haut.
    get study_room_sessions_path("classe", @classroom)
    assert_select "#toasts.top-0"
    get student_home_path
    assert_select "#toasts.top-0"
  end

  private

  def schedule_session(title, starts_at)
    Orm::StudyRoomSession.create!(classroom: @classroom, title:, starts_at:, ends_at: starts_at + 1.hour, organizer_id: @teacher.id,
                                  custom_questions: [ { "type" => "written", "prompt" => "Q1", "details" => "" } ])
  end
end

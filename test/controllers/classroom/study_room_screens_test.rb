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
    assert_select "h1", text: "Salle de révision"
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
    assert_select "body", text: /Aucune annonce|Aucun message/, count: 0
    assert_select "#room-announcements", 0
    assert_select "#room-messages", 0
    assert_select "form textarea#recreation-message"

    get study_room_sessions_path("classe", @classroom)
    assert_select "body", text: /Aucune séance programmée/, count: 1
    assert_select "a[href=?]", new_study_room_session_path("classe", @classroom)

    Orm::StudyRoomSession.create!(classroom: @classroom, title: "Fractions", starts_at: 1.day.from_now, ends_at: 1.day.from_now + 1.hour,
                                  organizer_id: @teacher.id,
                                  custom_questions: [ { "type" => "written", "prompt" => "Q1", "details" => "" } ])
    get study_room_sessions_path("classe", @classroom)
    assert_select "body", text: /Aucune séance programmée/, count: 0
    assert_select "#study_room_sessions li a", text: /Fractions/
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
end

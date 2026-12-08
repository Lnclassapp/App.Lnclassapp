require "test_helper"

# Chantier ux-salle-de-revision, lot W : la salle s'ouvre dans une fenêtre centrale (Turbo Frame) sur ordinateur.
class Classroom::StudyRoomWindowTest < ActionDispatch::IntegrationTest
  FRAME = { "Turbo-Frame" => "study_room_window" }.freeze

  setup do
    @classroom = create_classroom(study_room_pilot: true)
    @student = create_student(classroom: @classroom)
    @room = Orm::PrivateStudyRoom.create!(owner: @student, name: "Salle du soir")
    sign_in_as @student
  end

  test "the list carries the window: a dialog with an empty frame, and the room rows are marked to open in it" do
    get study_room_path

    assert_select "dialog#study_room_window_dialog turbo-frame#study_room_window[data-turbo-action=advance]", 1
    assert_select "dialog#study_room_window_dialog turbo-frame#study_room_window *", 0
    assert_select "dialog#study_room_window_dialog button[aria-label=?]", "Fermer"
    assert_select "a[href=?][data-window-link]", study_room_sessions_path("classe", @classroom)
    assert_select "a[href=?][data-window-link]", study_room_sessions_path("privees", @room)
  end

  test "a frame request for a room screen answers the frame alone, without the shell" do
    [ study_room_sessions_path("classe", @classroom), study_room_recreation_path("classe", @classroom),
      new_study_room_session_path("privees", @room), private_study_room_path(@room) ].each do |path|
      get path, headers: FRAME
      assert_response :success, path
      assert_select "turbo-frame#study_room_window h1", 1, path
      assert_select "[data-controller~=offline-session]", 0, path
      assert_select "aside", 0, path
    end
  end

  test "the same address opened directly is the full screen, shell included" do
    get study_room_sessions_path("classe", @classroom)

    assert_select "[data-controller~=offline-session]", 1
    assert_select "turbo-frame#study_room_window", 0
    assert_select "h1", 1
  end

  test "a request made by another frame keeps the layout of that frame" do
    get study_room_sessions_path("classe", @classroom), headers: { "Turbo-Frame" => "modal" }

    assert_select "turbo-frame#study_room_window", 0
  end
end

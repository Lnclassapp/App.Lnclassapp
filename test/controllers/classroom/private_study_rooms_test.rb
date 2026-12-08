require "test_helper"

class Classroom::PrivateStudyRoomsTest < ActionDispatch::IntegrationTest
  setup do
    @classroom = create_classroom(study_room_pilot: true)
    @owner = create_student(classroom: @classroom)
    @room = Orm::PrivateStudyRoom.create!(owner: @owner, name: "Révision en groupe")
  end

  test "an eligible student creates a named room and a student outside the pilot cannot create one" do
    sign_in_as @owner
    post private_study_rooms_path, params: { name: "  Mathématiques   ensemble " }
    room = Orm::PrivateStudyRoom.find_by!(owner: @owner, name: "Mathématiques ensemble")
    assert_redirected_to private_study_room_path(room)
    follow_redirect!
    assert_response :success

    sign_in_as create_student(classroom: create_classroom)
    assert_no_difference "Orm::PrivateStudyRoom.count" do
      post private_study_rooms_path, params: { name: "Hors pilote" }
    end
    assert_response :forbidden
  end

  test "official classroom is visible to assigned students and teachers only" do
    sign_in_as @owner
    get classroom_study_room_path(@classroom)
    assert_response :success
    assert_select "h1", text: @classroom.name

    sign_in_as create_student(classroom: create_classroom(study_room_pilot: true))
    get classroom_study_room_path(@classroom)
    assert_response :not_found

    sign_in_as create_teacher(classrooms: [ @classroom ])
    get classroom_study_room_path(@classroom)
    assert_response :success
  end

  test "a link survives student login and joins the private room across schools without opening Ma classe" do
    sign_in_as @owner
    code = issue("student")
    sign_out

    get study_room_invitation_path(code:)
    assert_response :success
    assert_equal "no-referrer", response.headers["Referrer-Policy"]
    assert_select "h1", text: "Rejoindre une salle privée"
    assert_not_includes response.body, @room.name

    post study_room_invitation_path, params: { code: }
    assert_redirected_to new_session_path

    student = create_student(classroom: create_classroom)
    sign_in_as student
    assert_redirected_to study_room_invitation_path
    follow_redirect!
    assert_select "input[type=hidden][name=code][value=?]", code

    assert_difference "Orm::PrivateStudyRoomMembership.count", 1 do
      post study_room_invitation_path, params: { code: }
    end
    assert_redirected_to private_study_room_path(@room)
    post study_room_invitation_path, params: { code: code.upcase }
    assert_redirected_to private_study_room_path(@room)
    assert_equal 1, @room.memberships.count

    get study_room_path
    assert_response :success
    assert_select "a[href=?]", study_room_sessions_path("privees", @room)
    assert_select "#study-room-classrooms", count: 0
    get classroom_study_room_path(@classroom)
    assert_response :not_found
  end

  test "a student with a valid code cannot read another private room or manage invitations" do
    sign_in_as @owner
    code = issue("student")
    student = create_student
    sign_in_as student
    post study_room_invitation_path, params: { code: }
    get private_study_room_path(@room)
    assert_response :success
    assert_select "#room-invitations", count: 0
    assert_includes response.headers["Cache-Control"], "no-store"

    outsider = Orm::PrivateStudyRoom.create!(owner: create_student, name: "Autre salle")
    get private_study_room_path(outsider)
    assert_response :not_found
    post issue_private_study_room_path(@room), params: { role: "student" }
    assert_response :not_found
  end

  test "a teacher link is consumed by an explicit activation and the guest is limited to one room" do
    sign_in_as @owner
    code = issue("teacher", "Mme Koffi")
    issued = @room.invitations.last
    sign_out

    get study_room_invitation_path(code:)
    assert_response :success
    assert_nil issued.reload.activated_at
    assert_no_difference "Orm::User.count" do
      post study_room_invitation_path, params: { code: }
    end
    assert_redirected_to guest_study_room_path(@room)
    follow_redirect!
    assert_response :success
    assert_includes response.body, "Mme Koffi"

    outsider = Orm::PrivateStudyRoom.create!(owner: create_student, name: "Autre salle")
    get guest_study_room_path(outsider)
    assert_response :not_found
    post study_room_invitation_path, params: { code: }
    assert_response :not_found
    get private_study_room_path(@room)
    assert_redirected_to new_session_path

    open_session do |owner_browser|
      owner_browser.sign_in_as @owner
      owner_browser.delete revoke_private_study_room_path(@room, invitation_id: issued.public_id)
      owner_browser.assert_redirected_to private_study_room_path(@room)
    end
    get guest_study_room_path(@room)
    assert_response :not_found
  end

  test "expired and revoked invitations refuse direct links and posted codes" do
    sign_in_as @owner
    expired_code = issue("student")
    @room.invitations.last.update!(expires_at: 1.minute.ago)
    revoked_code = issue("student")
    delete revoke_private_study_room_path(@room, invitation_id: @room.invitations.last.public_id)

    sign_in_as create_student
    [ expired_code, revoked_code, "a" * 16 ].each do |code|
      get study_room_invitation_path(code:)
      assert_response :not_found
      post study_room_invitation_path, params: { code: }
      assert_response :not_found
    end
  end

  test "an owner can appoint an admin and removal prevents reuse of earlier links" do
    student = create_student
    sign_in_as @owner
    code = issue("student")
    sign_in_as student
    post study_room_invitation_path, params: { code: }
    sign_in_as @owner
    member_path = member_private_study_room_path(@room, student_id: student.public_id)

    patch member_path, params: { operation: "promote" }
    assert_predicate @room.memberships.last, :admin?
    sign_in_as student
    issue("student")

    sign_in_as @owner
    patch member_path, params: { operation: "remove" }
    assert @room.memberships.last.revoked_at
    sign_in_as student
    get private_study_room_path(@room)
    assert_response :not_found
    post study_room_invitation_path, params: { code: }
    assert_response :forbidden
  end

  test "a room without a name, an invitation without a guest name and an unknown operation are refused" do
    sign_in_as @owner
    assert_no_difference "Orm::PrivateStudyRoom.count" do
      post private_study_rooms_path, params: { name: "   " }
    end
    assert_redirected_to study_room_path
    assert_equal I18n.t("classroom.private_study_rooms.create.invalid"), flash[:alert]

    assert_no_difference "Orm::PrivateStudyRoomInvitation.count" do
      post issue_private_study_room_path(@room), params: { role: "teacher", guest_name: " " }
    end
    assert_redirected_to private_study_room_path(@room)
    assert_equal I18n.t("classroom.private_study_rooms.issue.invalid"), flash[:alert]

    student = create_student
    code = issue("student")
    sign_in_as student
    post study_room_invitation_path, params: { code: }
    sign_in_as @owner
    patch member_private_study_room_path(@room, student_id: student.public_id), params: { operation: "ban" }
    assert_response :unprocessable_content
    assert_not @room.memberships.last.admin?
    assert_nil @room.memberships.last.revoked_at
  end

  test "a room opened by a frame other than the study room window keeps the bare frame layout" do
    sign_in_as @owner
    get private_study_room_path(@room), headers: { "Turbo-Frame" => "modal" }
    assert_response :success
    assert_select "[data-controller~=offline-session]", 0
    assert_select "h1", text: @room.name
  end

  test "the guest screen of a room that does not exist is not found" do
    get guest_study_room_path("inconnue")
    assert_response :not_found
  end

  private

  def issue(role, guest_name = nil)
    post issue_private_study_room_path(@room), params: { role:, guest_name: }
    assert_response :created
    assert_includes response.headers["Cache-Control"], "no-store"
    link = css_select("#study-room-invite-link").first["value"]
    code = URI.decode_www_form(URI.parse(link).query).to_h.fetch("code")
    assert_not_equal code, @room.invitations.last.code_digest
    code
  end
end

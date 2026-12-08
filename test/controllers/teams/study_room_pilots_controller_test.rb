require "test_helper"

class Teams::StudyRoomPilotsControllerTest < ActionDispatch::IntegrationTest
  test "an admin can select a school then enable and disable one classroom" do
    classroom = create_classroom
    admin = create_team_member
    sign_in_as admin

    get teams_study_room_pilot_path(school: classroom.school.public_id)
    assert_response :success
    assert_select "button", text: "Activer #{classroom.name}"

    patch teams_study_room_pilot_path, params: { scope: "classroom", key: classroom.public_id, enabled: "1", school: classroom.school.public_id }
    assert_redirected_to teams_study_room_pilot_path(school: classroom.school.public_id)
    assert_predicate classroom.reload, :study_room_pilot?
    assert Orm::AuditEvent.exists?(action: "study_room.pilot_changed", actor_id: admin.id, subject_id: classroom.id)

    patch teams_study_room_pilot_path, params: { scope: "classroom", key: classroom.public_id, enabled: "0" }
    assert_not classroom.reload.study_room_pilot?
  end

  test "without a selected school the page lists no classroom" do
    classroom = create_classroom
    sign_in_as create_team_member

    get teams_study_room_pilot_path
    assert_response :success
    assert_select "button", text: "Activer #{classroom.name}", count: 0
  end

  test "an admin can enable a level without editing its classrooms" do
    classroom = create_classroom
    sign_in_as create_team_member

    patch teams_study_room_pilot_path, params: { scope: "level", key: classroom.level.slug, enabled: "1" }
    assert_redirected_to teams_study_room_pilot_path
    assert_predicate classroom.level.reload, :study_room_pilot?
    assert_not classroom.reload.study_room_pilot?
  end

  test "a non-admin cannot read or change targeting and malformed payloads are refused" do
    level = create_level
    sign_in_as create_team_member(team_role: "field")

    get teams_study_room_pilot_path
    assert_response :forbidden
    patch teams_study_room_pilot_path, params: { scope: "level", key: level.slug, enabled: "1" }
    assert_response :forbidden

    sign_in_as create_team_member
    patch teams_study_room_pilot_path, params: { scope: "level", key: level.slug, enabled: "anything" }
    assert_response :unprocessable_content
    assert_not level.reload.study_room_pilot?
  end

  test "an archived classroom cannot be enabled" do
    classroom = create_classroom(status: "archived")
    sign_in_as create_team_member

    patch teams_study_room_pilot_path, params: { scope: "classroom", key: classroom.public_id, enabled: "1" }
    assert_response :not_found
    assert_not classroom.reload.study_room_pilot?
  end
end

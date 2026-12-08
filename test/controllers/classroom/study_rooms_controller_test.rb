require "test_helper"

class Classroom::StudyRoomsControllerTest < ActionDispatch::IntegrationTest
  test "a pilot classroom exposes direct student navigation and opens the room" do
    classroom = create_classroom(study_room_pilot: true)
    sign_in_as create_student(classroom:)

    get student_home_path
    assert_response :success
    assert_select "#study_room_home_link[href=?]", study_room_path
    assert_select "aside nav[aria-label=?] a[href=?]", I18n.t("shared.navigation.sidebar.label"), study_room_path
    assert_select "#student_more_sheet a[href=?], #sidebar_secondary a[href=?]", study_room_path, study_room_path, 0

    get study_room_path
    assert_response :success
    assert_select "li", text: classroom.name
  end

  test "a different classroom at the same level requires a level pilot or its own pilot" do
    level = create_level
    create_classroom(level:, study_room_pilot: true)
    classroom = create_classroom(level:)
    sign_in_as create_student(classroom:)

    get study_room_path
    assert_response :not_found
    get student_home_path
    assert_select "a[href=?]", study_room_path, 0

    level.update!(study_room_pilot: true)
    get study_room_path
    assert_response :success
  end

  test "leaving a classroom revokes access to the pilot" do
    classroom = create_classroom(study_room_pilot: true)
    student = create_student(classroom:)
    sign_in_as student

    Orm::ClassroomStudent.find_by!(classroom:, student:).update!(left_at: Time.current)
    get study_room_path
    assert_response :not_found
  end

  test "without the pilot, the teacher's home has no study room pastille" do
    sign_in_as create_teacher(classrooms: [ create_classroom ])

    get teacher_home_path

    assert_select "#study_room_home_link", 0
  end

  test "a teacher can only access assigned pilot classrooms in the current school" do
    eligible = create_classroom(study_room_pilot: true)
    other = create_classroom(school: eligible.school, study_room_pilot: true)
    teacher = create_teacher(classrooms: [ eligible ])
    sign_in_as teacher

    get teacher_home_path
    assert_response :success
    assert_select "#study_room_home_link[href=?]", study_room_path
    assert_select "aside nav[aria-label=?] a[href=?]", I18n.t("shared.navigation.sidebar.label"), study_room_path
    # Lot G : une pastille ronde à icône de la grille des fiches de cours, avant « Inviter » ; plus de bouton cerclé.
    assert_select "#teacher_home_course_levels li a#study_room_home_link svg[aria-hidden=true]"
    assert_select "a#study_room_home_link.ui-button", 0
    assert_equal %w[study_room_home_link course_level_invite], css_select("#teacher_home_course_levels li a").map { it["id"] }.last(2)

    get study_room_path
    assert_response :success
    assert_select "li", text: eligible.name
    assert_select "li", text: other.name, count: 0

    Orm::TeacherClassroom.find_by!(teacher:, classroom: eligible).destroy!
    get study_room_path
    assert_response :not_found
  end

  test "an inactive classroom or an old school year does not open the pilot" do
    old_classroom = create_classroom(school_year: current_school_year(on: 1.year.ago.to_date), study_room_pilot: true)
    sign_in_as create_student(classroom: old_classroom)
    get study_room_path
    assert_response :not_found

    archived = create_classroom(status: "archived", study_room_pilot: true)
    sign_in_as create_student(classroom: archived)
    get study_room_path
    assert_response :not_found
  end

  test "anonymous visitors must sign in and team members cannot access the student and teacher entry" do
    get study_room_path
    assert_redirected_to new_session_path

    sign_in_as create_team_member
    get study_room_path
    assert_response :forbidden
  end
end

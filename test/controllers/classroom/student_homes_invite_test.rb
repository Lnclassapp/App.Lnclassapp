require "test_helper"

# Lot B (partage-classe-k-factor), UDR partage-de-classe §3.3: the invitations of the student home. Lot J (UDR accueil-eleve-ton-prochain-exercice §3.1, §3.4):
# the classmates tile has left the grid for « Ma classe » (StudentClassroomInviteQrTest); the teacher banner stays, the only « Inviter » of the home.
class Classroom::StudentHomesInviteTest < ActionDispatch::IntegrationTest
  setup do
    @classroom = create_classroom(name: "3e B", school: create_school(name: "Collège Moderne"))
    @student = create_student(classroom: @classroom)
    sign_in_as(@student)
  end

  test "the classmates tile is no longer in the grid: no cell, no POST to the class invitation, no section" do
    get student_home_path

    assert_select "#student_invite_classmates, #student_invite_cell, #student_invite_tile", count: 0
    assert_select "form[action=?]", class_invite_path, count: 0
    assert_select "nav#student_subjects li#student_more_cell"
  end

  test "the teacher invitation shows while the classroom has no teacher" do
    get student_home_path

    assert_select "section#student_invite_banner"
  end

  test "the teacher invitation disappears when the classroom has a teacher" do
    create_teacher(classrooms: [ @classroom ])
    get student_home_path

    assert_select "section#student_invite_banner", count: 0
    assert_select "#student_invite_cell", count: 0
  end

  test "a student without a classroom sees neither" do
    Orm::ClassroomStudent.where(student_id: @student.id).update_all(left_at: Time.current)
    get student_home_path

    assert_select "#student_invite_cell", count: 0
  end
end

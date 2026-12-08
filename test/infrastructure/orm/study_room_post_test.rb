require "test_helper"

# ADR-0153 : le nom d'un auteur est celui du compte, ou celui de l'invité d'une salle privée.
class Orm::StudyRoomPostTest < ActiveSupport::TestCase
  test "author_name is the account name for a student" do
    student = create_student
    post = Orm::StudyRoomPost.new(kind: "message", body: "Salut", author: student)

    assert_equal "#{student.first_name} #{student.last_name}", post.author_name
  end

  test "author_name is the guest name for an invited teacher" do
    room = Orm::PrivateStudyRoom.create!(owner: create_student, name: "Salle")
    invitation = room.invitations.create!(role: "teacher", guest_name: "Mme Durand", code_digest: "d", expires_at: 1.day.from_now)
    post = Orm::StudyRoomPost.create!(private_study_room: room, kind: "message", body: "Bonjour", author_invitation: invitation)

    assert_equal "Mme Durand", post.author_name
  end
end

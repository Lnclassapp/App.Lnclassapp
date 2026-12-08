require "test_helper"

module Queries
  module Classroom
    # ADR-0153 : les droits de la salle se résolvent à chaque requête, selon le type de salle.
    class StudyRoomAccessQueryTest < ActiveSupport::TestCase
      setup do
        @owner = create_student
        @room = Orm::PrivateStudyRoom.create!(owner: @owner, name: "Maths")
        @query = StudyRoomAccessQuery.new
        @now = Time.current
      end

      def actor(user, role = :student) = Entities::Identity::Actor.new(user_id: user.id, role:)

      def invitation(role: "teacher", activated: true, expires_at: @now + 1.day)
        @room.invitations.create!(role:, guest_name: ("Mme Durand" if role == "teacher"), code_digest: SecureRandom.hex(8), expires_at:,
                                  activated_at: (@now if activated))
      end

      def call(kind, key: nil, public_id: @room.public_id, actor: nil) = @query.call(kind:, public_id:, actor:, guest_key: key, at: @now)

      test "an official room resolves for its teacher as moderator and announcer" do
        classroom = create_classroom(study_room_pilot: true)
        teacher = create_teacher
        Orm::TeacherSchool.find_or_create_by!(teacher:, school: classroom.school)
        Orm::TeacherClassroom.create!(teacher:, classroom:)

        access = call("classe", public_id: classroom.public_id, actor: Entities::Identity::Actor.new(user_id: teacher.id, role: :teacher, school_id: classroom.school_id))

        assert access.moderator
        assert_predicate access, :announce?
        assert_equal({ classroom_id: classroom.id }, access.scope)
      end

      test "a private room resolves for its owner and refuses a stranger" do
        access = call("privees", actor: actor(@owner))

        assert access.moderator
        assert_not access.official?
        assert_equal({ private_study_room_id: @room.id }, access.scope)
        assert_nil call("privees", actor: actor(create_student))
      end

      test "an activated teacher guest resolves without account" do
        guest = invitation
        access = call("invite", key: guest.public_id)

        assert_equal [ guest, nil, false ], [ access.guest, access.actor, access.moderator ]
        assert_not_predicate access, :announce?
        assert_equal({ a: nil, i: guest.id }, access.attribution(account: :a, invitation: :i))
      end

      test "a guest is refused without key, for an unknown room, an inactive, student or expired invitation" do
        assert_nil call("invite")
        assert_nil call("invite", key: invitation.public_id, public_id: "inconnue")
        assert_nil call("invite", key: invitation(activated: false).public_id)
        assert_nil call("invite", key: invitation(role: "student").public_id)
        assert_nil call("invite", key: invitation(expires_at: @now - 1).public_id)
      end

      test "an unknown kind resolves nothing" do
        assert_nil call("autre", actor: actor(@owner))
      end
    end
  end
end
